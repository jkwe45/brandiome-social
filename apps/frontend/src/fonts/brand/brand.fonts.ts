import localFont from 'next/font/local';

// Latin and Cyrillic are separate subsets, so every family is two faces joined
// in global.scss. next/font/local needs literal values in each call.

const onestLatin = localFont({
  src: './onest-latin.woff2',
  weight: '400 600',
  variable: '--font-onest-latin',
  display: 'swap',
  adjustFontFallback: false,
  preload: true,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD',
    },
  ],
});

const onestCyrillic = localFont({
  src: './onest-cyrillic.woff2',
  weight: '400 600',
  variable: '--font-onest-cyrillic',
  display: 'swap',
  adjustFontFallback: false,
  preload: true,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    },
  ],
});

const geologicaLatin = localFont({
  src: './geologica-latin.woff2',
  weight: '500 600',
  variable: '--font-geologica-latin',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD',
    },
  ],
});

const geologicaCyrillic = localFont({
  src: './geologica-cyrillic.woff2',
  weight: '500 600',
  variable: '--font-geologica-cyrillic',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    },
  ],
});

const jetbrainsLatin = localFont({
  src: './jetbrains-mono-latin.woff2',
  weight: '500',
  variable: '--font-mono-latin',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD',
    },
  ],
});

const jetbrainsCyrillic = localFont({
  src: './jetbrains-mono-cyrillic.woff2',
  weight: '500',
  variable: '--font-mono-cyrillic',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    },
  ],
});

export const fontVariables = [
  onestLatin.variable,
  onestCyrillic.variable,
  geologicaLatin.variable,
  geologicaCyrillic.variable,
  jetbrainsLatin.variable,
  jetbrainsCyrillic.variable,
].join(' ');
