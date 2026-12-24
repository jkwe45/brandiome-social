import { describe, expect, it } from 'vitest';
import { looksLikeLead } from './inbox.lead.rule';

describe('lead rule', () => {
  it.each([
    'Сколько стоит?',
    'А какая цена?',
    'Цену напишите пожалуйста',
    'Почём кружка',
    'Как заказать?',
    'Где можно купить такую?',
    'Хочу заказать две',
    'Есть в наличии?',
    'Доставляете в Казань?',
    'Как с вами связаться?',
    'Дайте ваш номер',
    'Пришлите прайс',
    'How much is it?',
    "What's the price",
    'how can I order one?',
    'Where can I buy this',
    'Is this still available?',
    'Do you ship to Canada?',
    'Can I get your WhatsApp?',
    'Koliko košta?',
    'Колико кошта',
    'Koja je cijena?',
    'Kako mogu da naručim?',
    'Ima li na stanju?',
    'Wie viel kostet das?',
    'Wo kann ich das bestellen?',
    'Ist das auf Lager?',
    '¿Cuánto cuesta?',
    'Precio por favor',
    '¿Dónde puedo comprarlo?',
    'Hacen envíos?',
  ])('finds a buying question: %s', (text) => {
    expect(looksLikeLead(text)).toBe(true);
  });

  it.each([
    'Great video, thanks!',
    'Отличное видео, спасибо',
    'Центр города такой красивый',
    'Оценка пять из пяти',
    'Priceless moment',
    'How much I love this!',
    'La cena estuvo rica',
    'Сколько лет прошло',
    '',
  ])('leaves other comments alone: %s', (text) => {
    expect(looksLikeLead(text)).toBe(false);
  });
});
