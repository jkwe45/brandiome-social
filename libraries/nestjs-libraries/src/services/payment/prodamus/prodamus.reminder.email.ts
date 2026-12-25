import { BRAND_NAME } from '@gitroom/helpers/utils/brand';

const date = (value: Date, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(value);

export const reminderEmail = (language: string, ends: Date, url: string) => {
  const link = `<a href="${url}">${url}</a>`;
  return language === 'ru'
    ? {
        subject: `Тариф ${BRAND_NAME} скоро закончится`,
        html: `Ваш тариф заканчивается ${date(
          ends,
          'ru-RU'
        )}. Он не продлевается сам, и без вашего действия ничего не спишется. Продлить тариф можно на странице оплаты: ${link}`,
      }
    : {
        subject: `Your ${BRAND_NAME} plan ends soon`,
        html: `Your plan ends on ${date(
          ends,
          'en-GB'
        )}. It does not renew by itself, and nothing is charged unless you act. You can extend it on the billing page: ${link}`,
      };
};
