// Text from people and platforms is drawn only after this: what the font cannot
// show (emoji, other scripts) and what can reorder or hide text is removed

// "bold" and "italic" letters of social posts are math symbols in Unicode
const MATH_LETTERS = /[\u{1D400}-\u{1D7FF}]/gu;
const BREAKS = /[\t\n\v\f\r\u0085\u2028\u2029]/g;
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu;
// stacked accents would climb over the lines above
const PILED_MARKS = /(\p{M}{2})\p{M}+/gu;

export const cleanText = (
  value: string,
  hasGlyph: (codePoint: number) => boolean
) =>
  Array.from(
    String(value ?? '')
      .normalize('NFC')
      .replace(MATH_LETTERS, (letter) => letter.normalize('NFKC'))
      .replace(BREAKS, ' ')
      .replace(INVISIBLE, '')
      .replace(PILED_MARKS, '$1')
      // a narrow no-break space keeps numbers together, as the usual one does
      .replace(/\u202F/g, '\u00A0')
      .replace(/(?!\u00A0)\p{Zs}/gu, ' ')
  )
    .filter((char) => char === ' ' || hasGlyph(char.codePointAt(0)!))
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();

export const hasLetters = (value: string) => /[\p{L}\p{N}]/u.test(value);

export const safeLink = (value?: string) => {
  if (!value || value.length > 2000) {
    return undefined;
  }
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
};
