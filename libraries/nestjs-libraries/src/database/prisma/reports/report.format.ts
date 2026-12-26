import type { ReportLang } from './report.types';

// below this a percentage of a change says more than it knows
export const MIN_PERCENT_BASE = 20;

const LOCALE: Record<ReportLang, string> = { ru: 'ru-RU', en: 'en-GB' };

export const formatNumber = (lang: ReportLang, value: number) =>
  new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 1 }).format(
    value
  );

export const formatSigned = (lang: ReportLang, value: number) =>
  value === 0
    ? formatNumber(lang, 0)
    : `${value > 0 ? '+' : '−'}${formatNumber(lang, Math.abs(value))}`;

// '' when the previous value is too small or the rounded change is nothing
export const formatPercent = (
  lang: ReportLang,
  current: number,
  previous: number
) => {
  if (previous < MIN_PERCENT_BASE) {
    return '';
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  return percent ? `${formatSigned(lang, percent)}%` : '';
};

const date = (value: string | Date) =>
  typeof value === 'string'
    ? new Date(`${value.slice(0, 10)}T00:00:00Z`)
    : value;

export const formatDate = (
  lang: ReportLang,
  value: string | Date,
  options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }
) =>
  new Intl.DateTimeFormat(LOCALE[lang], { ...options, timeZone: 'UTC' }).format(
    date(value)
  );

export const formatDay = (lang: ReportLang, value: string | Date) =>
  formatDate(lang, value, { day: 'numeric', month: 'short' });

export const plural = (
  lang: ReportLang,
  count: number,
  forms: Partial<Record<Intl.LDMLPluralRule, string>>
) => forms[new Intl.PluralRules(LOCALE[lang]).select(count)] ?? forms.other!;
