// Which texts are worth a translation call

// nothing to translate in them: links, mentions and hashtags stay as they are
const KEPT = /(https?:\/\/|www\.)\S+|[@#][\p{L}\p{M}\p{N}_.]+/gu;
// Cyrillic letters Russian does not have: Ukrainian, Belarusian, Kazakh and
// other languages a Russian reader still needs a translation of
const NOT_RUSSIAN = /[іїєґўқғңөұүһәӣӯҳҷђјљњћџѓќѕ]/iu;
// ...and their common words, for a text that happens to have none of the letters.
// A wrong guess only costs a call: the model answers that nothing is needed
const NOT_RUSSIAN_WORDS =
  /(?<!\p{L})(дякую|дуже|буде|коли|що|щоб|це|цей|ця|як|чому|немає|добре|треба|також|дзякуй|вельмі|калі|гэта|што)(?!\p{L})/iu;

export const needsTranslation = (text: string, language: string) => {
  const rest = text.normalize('NFC').replace(KEPT, ' ');
  const letters = rest.match(/\p{L}/gu);
  if (!letters) {
    return false;
  }
  if (
    language !== 'ru' ||
    NOT_RUSSIAN.test(rest) ||
    NOT_RUSSIAN_WORDS.test(rest)
  ) {
    return true;
  }
  const cyrillic = letters.filter((x) => /\p{Script=Cyrillic}/u.test(x));
  return cyrillic.length * 2 <= letters.length;
};
