export const formatNumber = (
  value: number,
  language?: string,
  compact = true
) =>
  new Intl.NumberFormat(
    language,
    compact
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { maximumFractionDigits: 2 }
  ).format(value || 0);

// `value` is in percent: 12.5 is 12.5%
export const formatPercent = (value: number, language?: string, digits = 1) =>
  new Intl.NumberFormat(language, {
    style: 'percent',
    maximumFractionDigits: digits,
  }).format((value || 0) / 100);

export const formatSeconds = (value: number, language?: string) =>
  new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow',
    maximumFractionDigits: 1,
  }).format(value || 0);
