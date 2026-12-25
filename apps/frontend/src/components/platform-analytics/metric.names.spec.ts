import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import en from '../../../../../libraries/react-shared-libraries/src/translation/locales/en/translation.json';
import ru from '../../../../../libraries/react-shared-libraries/src/translation/locales/ru/translation.json';
import { METRIC_NAMES, metricKey } from './metric.names';

const providers = join(
  process.cwd(),
  'libraries/nestjs-libraries/src/integrations/social'
);

// The names written out in the analytics methods of every provider
const written = () =>
  readdirSync(providers)
    .filter((file) => file.endsWith('.provider.ts'))
    .flatMap((file) => {
      const source = readFileSync(join(providers, file), 'utf8');
      return source
        .split(/^ {2}(?=(?:override |private |protected )?(?:async )?\w+\s*\()/m)
        .filter((method) => /^[\w ]*[aA]nalytics\w*\s*\(/.test(method))
        .flatMap((method) => [
          ...method.matchAll(/\blabel(?::| =) '([A-Z][^'\n]*)'/g),
          ...method.matchAll(/all\['([A-Z][^'\n]*)'\]\.push/g),
        ])
        .map((match) => match[1]);
    });

describe('metric names', () => {
  it('lists every name a provider writes out', () => {
    const missing = [...new Set(written())].filter(
      (name) => !METRIC_NAMES.includes(name)
    );
    expect(written().length).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });

  it.each([
    ['en', en],
    ['ru', ru],
  ])('has each of them in %s', (_, locale) => {
    const missing = METRIC_NAMES.filter(
      (name) => !(locale as Record<string, string>)[metricKey(name)]
    );
    expect(missing).toEqual([]);
  });

  it('has no English left in Russian', () => {
    const same = METRIC_NAMES.filter(
      (name) =>
        !['Email', 'Reels', 'Stories'].includes(name) &&
        (ru as Record<string, string>)[metricKey(name)] === name
    );
    expect(same).toEqual([]);
  });
});
