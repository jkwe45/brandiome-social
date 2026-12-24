// Which comments look like a buying question: price, how to order,
// availability or a way to get in touch. Plain patterns and no AI, so the
// result is free and predictable. Matched on lowercased text with "ё" as "е".
const RULES: Record<string, string[]> = {
  ru: [
    'цен(а|у|ы|е|ой|ник)',
    'стоимост\\p{L}*',
    'прайс\\p{L}*',
    'поч[её]м',
    'сколько (\\p{L}+ )?(стоит|стоят|будет стоить)',
    'сколько за',
    '(как|где) (\\p{L}+ )?(заказать|купить|приобрести|записаться)',
    'хочу (\\p{L}+ )?(заказать|купить|приобрести|записаться)',
    'в наличии',
    '(доставляете|доставите|отправляете)',
    'как (\\p{L}+ ){0,3}связаться',
    '(ваш|ваши) (телефон|номер|контакт\\p{L}*)',
  ],
  en: [
    'prices?',
    'pricing',
    'how much (is|are|does|do|for|would)',
    'how much\\s*\\?',
    'how (can|do|to) (i )?(order|buy|purchase|book)',
    'where (can|do) (i|we) (buy|get|order)',
    "(i want|i would like|i'd like|i’d like) to (order|buy|purchase|book)",
    'in stock',
    '(is|are) (it|this|these|they) (still )?available',
    'do you (ship|deliver)',
    'your (phone|number|email|whatsapp|contact)',
    'how (can|do) (i|we) (contact|reach) you',
  ],
  // Serbian, Latin and Cyrillic. "cena" alone means dinner in Spanish
  sr: [
    'koliko (košta|kosta|koštaju|kostaju|staje)',
    'колико (кошта|коштају|стаје)',
    '(koja|kolika) (je )?c(ij)?ena',
    'kako (\\p{L}+ )?(da )?(naručim|narucim|poručim|porucim|kupim)',
    '(gde|gdje) (\\p{L}+ )?(da )?(kupim|naručim|narucim|poručim|porucim)',
    'na stanju',
    'на стању',
  ],
  de: [
    'wie ?viel kostet',
    'was kostet',
    'preis(e)?',
    'wo (kann|könnte) (ich|man) .{0,30}(kaufen|bestellen)',
    'wie (kann|könnte) (ich|man) .{0,30}(kaufen|bestellen)',
    'auf lager',
    'lieferbar',
  ],
  es: [
    'cu[aá]nto (cuesta|cuestan|vale|valen|sale)',
    'precios?',
    'c[oó]mo (puedo )?(pedir|comprar|ordenar|reservar)',
    'd[oó]nde (puedo )?(comprar|conseguir)(lo|la|los|las)?',
    'quiero (comprar|pedir)',
    'hacen env[ií]os',
  ],
};

// whole words: "центр" is not "цена" and "priceless" is not "price"
const PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(${Object.values(RULES)
    .flat()
    .join('|')})(?![\\p{L}\\p{N}])`,
  'u'
);

export const looksLikeLead = (text: string) =>
  PATTERN.test(text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' '));
