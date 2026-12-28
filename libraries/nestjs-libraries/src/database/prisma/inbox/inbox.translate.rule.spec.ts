import { describe, expect, it } from 'vitest';
import { needsTranslation } from './inbox.translate.rule';

describe('needsTranslation', () => {
  it.each([
    '',
    '   ',
    '🔥🔥 👍',
    '100 500 !!!',
    'https://example.com/a?b=c',
    'www.example.com',
    '@anna @bob_1 👋',
    '#sale #new',
  ])('spends nothing on %j', (text) => {
    expect(needsTranslation(text, 'en')).toBe(false);
    expect(needsTranslation(text, 'ru')).toBe(false);
  });

  it.each([
    'Отличная кружка!',
    'Сколько стоит iPhone?',
    '@anna спасибо https://example.com',
  ])('leaves %j to a Russian reader', (text) => {
    expect(needsTranslation(text, 'ru')).toBe(false);
  });

  it.each([
    'Great mug!',
    'Дуже гарно, дякую тобі',
    'Вельмі прыгожа ў вас',
    'Қалай тұрады?',
    'Love it, спс',
    'שלום',
    '素敵',
  ])('translates %j for a Russian reader', (text) => {
    expect(needsTranslation(text, 'ru')).toBe(true);
  });

  it('sends any text with letters for other languages', () => {
    expect(needsTranslation('Great mug!', 'en')).toBe(true);
    expect(needsTranslation('Отличная кружка!', 'en')).toBe(true);
  });

  it.each([
    'Дякую, дуже корисно! Коли буде наступний допис?',
    'Що це таке?',
    'Дзякуй, вельмі добра',
  ])('knows Ukrainian and Belarusian by their words: %s', (text) => {
    expect(needsTranslation(text, 'ru')).toBe(true);
  });

  it('does not take a part of a Russian word for one of them', () => {
    expect(needsTranslation('Маяк и сцена, цель та же', 'ru')).toBe(false);
  });
});
