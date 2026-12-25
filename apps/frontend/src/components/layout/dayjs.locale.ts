'use client';

import dayjs from 'dayjs';
import i18next from '@gitroom/react/translation/i18next';
import 'dayjs/locale/ar';
import 'dayjs/locale/de';
import 'dayjs/locale/es';
import 'dayjs/locale/fr';
import 'dayjs/locale/he';
import 'dayjs/locale/it';
import 'dayjs/locale/ja';
import 'dayjs/locale/ko';
import 'dayjs/locale/pt';
import 'dayjs/locale/ru';
import 'dayjs/locale/tr';
import 'dayjs/locale/vi';
import 'dayjs/locale/zh';

// one place sets the dayjs language, so every page formats dates the same way,
// whichever page is opened first
const apply = () => {
  dayjs.locale(i18next.resolvedLanguage || 'en');
};

i18next.on('languageChanged', apply);
i18next.on('initialized', apply);
apply();

const MONTH_FIRST = ['en', 'zh', 'ja', 'ko'];

export const dayMonthFormat = () =>
  MONTH_FIRST.includes(dayjs.locale()) ? 'MMM D' : 'D MMM';

export const dayMonthYearFormat = () =>
  MONTH_FIRST.includes(dayjs.locale()) ? 'MMM D, YYYY' : 'D MMM YYYY';
