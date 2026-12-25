// The Prodamus signature: HMAC-SHA256 over the data as PHP would write it after
// ksort(): every value a string, keys sorted, unicode as is, slashes escaped
import { createHmac, timingSafeEqual } from 'crypto';

// these carry a signature themselves and are never signed
const SIGNATURE_FIELDS = ['signature', 'sign', '_payform_sign'];

const NUMERIC = /^(0|-?[1-9]\d*)$/;

const compareKeys = (a: string, b: string) =>
  NUMERIC.test(a) && NUMERIC.test(b)
    ? Number(a) - Number(b)
    : Buffer.compare(Buffer.from(a), Buffer.from(b));

// PHP escapes slashes, and the two line separators even with unicode kept
const quote = (value: string) =>
  JSON.stringify(value)
    .replace(/\//g, '\\/')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

const scalar = (value: unknown) => {
  if (value === null || value === undefined || value === false) {
    return '';
  }
  return value === true ? '1' : String(value);
};

const entriesOf = (value: object): [string, unknown][] =>
  value instanceof Map ? [...value.entries()] : Object.entries(value);

// Takes plain objects, arrays and Maps. A Map keeps the order of integer-like
// keys, which a plain object would not
export const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== 'object') {
    return quote(scalar(value));
  }

  const entries = entriesOf(value).sort(([a], [b]) => compareKeys(a, b));
  // PHP writes a list only when the keys are exactly 0..n-1
  if (entries.every(([key], index) => key === String(index))) {
    return `[${entries.map(([, item]) => canonicalJson(item)).join(',')}]`;
  }
  return `{${entries
    .map(([key, item]) => `${quote(key)}:${canonicalJson(item)}`)
    .join(',')}}`;
};

export const sign = (data: object, key: string) => {
  const signed = new Map(
    entriesOf(data).filter(([name]) => !SIGNATURE_FIELDS.includes(name))
  );
  return createHmac('sha256', key)
    .update(canonicalJson(signed), 'utf8')
    .digest('hex');
};

export const verify = (data: object, key: string, signature?: string) => {
  if (!signature) {
    return false;
  }
  const expected = Buffer.from(sign(data, key));
  const actual = Buffer.from(signature.toLowerCase());
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};
