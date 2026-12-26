import type { ReportTexts, Trend } from './report.texts';
import type { ReportMetric } from './report.types';
import { formatNumber, plural } from './report.format';

// «в 1 канале», «в 2 каналах»
const inChannels = (n: number) =>
  `${n}\u00a0${plural('ru', n, { one: 'канале', other: 'каналах' })}`;
const posts = (n: number) =>
  `${formatNumber('ru', n)} ${plural('ru', n, {
    one: 'публикация',
    few: 'публикации',
    other: 'публикаций',
  })}`;
const METRIC: Record<ReportMetric, string> = {
  views: 'Просмотры',
  reactions: 'Реакции',
  comments: 'Комментарии',
};
const TREND: Record<Trend, string> = {
  up: 'выросли',
  down: 'снизились',
  same: 'не изменились',
};

export const ru: ReportTexts = {
  title: 'Отчёт по соцсетям',
  allChannels: 'Все каналы',
  made: (date) => `Составлен ${date}`,
  period: (from, to, days) => `${from} – ${to} (${days} дней)`,
  page: (page, pages) => `Стр. ${page} из ${pages}`,
  noData: 'нет данных',
  tiles: {
    followers: 'Подписчики',
    views: 'Просмотры',
    reactions: 'Реакции',
    comments: 'Комментарии',
    posts: 'Публикации',
    noPrevious: 'не с чем сравнить',
    noChange: 'без изменений',
    changeForPeriod: 'за период',
    compared:
      'Изменения — к предыдущему периоду такой же длины; у подписчиков — внутри периода.',
    ofChannels: (count, total) =>
      `по ${count} из ${total} ${plural('ru', total, {
        one: 'канала',
        other: 'каналов',
      })}`,
    comparedIn: (count) => `сравнение в ${inChannels(count)}`,
    changeIn: (count) => `изменение в ${inChannels(count)}`,
  },
  sections: {
    summary: 'Коротко',
    charts: 'По дням',
    channels: 'По каналам',
    posts: 'Лучшие публикации',
    newestPosts: 'Последние публикации',
    about: 'О цифрах',
    continued: (title) => `${title} (продолжение)`,
  },
  chart: {
    posts: 'Публикации по дням',
    views: 'Просмотры по дням',
    max: (value) => `максимум: ${value}`,
    viewsFrom: (names) => `Просмотры по дням есть только для: ${names}`,
  },
  table: {
    channel: 'Канал',
    followers: 'Подписчики',
    views: 'Просмотры',
    reactions: 'Реакции',
    comments: 'Коммент.',
    posts: 'Посты',
    note: 'Примечание',
    empty: 'Нет подключённых каналов.',
  },
  status: {
    disabled: 'отключён',
    reconnect: 'нужно переподключить',
    unsupported: 'нет статистики',
    range: 'период недоступен',
    error: 'не загрузилось',
    empty: 'пустой ответ',
  },
  post: {
    open: 'Открыть пост',
    noText: 'Публикация без текста',
    unreadable: 'Текст нельзя показать в этом отчёте',
    none: 'нет данных о просмотрах и реакциях',
    views: 'Просмотры',
    reactions: 'Реакции',
    comments: 'Комментарии',
  },
  summary: {
    noChannels: 'Нет каналов для отчёта.',
    posts: (count, previous) => {
      const diff = count - previous;
      const tail = diff
        ? `на ${formatNumber('ru', Math.abs(diff))} ${
            diff > 0 ? 'больше' : 'меньше'
          }, чем`
        : 'столько же, сколько';
      return `За период вышло ${posts(
        count
      )}: ${tail} за предыдущий (${formatNumber('ru', previous)}).`;
    },
    noPosts: (previous) =>
      `За период не вышло ни одной публикации (за предыдущий: ${formatNumber(
        'ru',
        previous
      )}).`,
    metric: (code, trend, current, previous, change, count) =>
      `${METRIC[code]} ${
        TREND[trend]
      }: ${current} против ${previous} за предыдущий период${
        change ? ` (${change})` : ''
      }${
        count
          ? `; посчитано в ${inChannels(count)} с данными за оба периода`
          : ''
      }.`,
    metricNoPrevious: (code, value) =>
      `${METRIC[code]}: ${value}. Данных за предыдущий период для сравнения нет.`,
    noStatistics:
      'Статистика от площадок не получена, поэтому просмотры, реакции и комментарии не показаны; причины указаны в разделе «О цифрах».',
    followers: (diff, amount, count) => {
      const head = diff
        ? `Подписчиков стало ${diff > 0 ? 'больше' : 'меньше'} на ${amount}`
        : 'Число подписчиков не изменилось';
      return `${head}${count ? ` (посчитано в ${inChannels(count)})` : ''}.`;
    },
    bestChannel: (name, views, total) =>
      `Больше всего просмотров дал канал «${name}»: ${views} из ${total}.`,
    bestPost: (date, channel, views, newest) =>
      `Больше всего просмотров ${
        newest ? `среди ${newest} последних публикаций ` : ''
      }у поста от ${date} в канале «${channel}»: ${views}.`,
    missing: (count, total) =>
      `Нет статистики по ${count} из ${total} ${plural('ru', total, {
        one: 'канала',
        other: 'каналов',
      })}; причины указаны в разделе «О цифрах».`,
  },
  notes: {
    status: {
      disabled: 'Канал отключён',
      reconnect: 'Канал нужно переподключить',
      unsupported: 'Площадка не отдаёт статистику',
      range: 'Площадка не отдаёт данные за такой период',
      error: 'Статистику не удалось загрузить',
      empty: 'Площадка ничего не вернула',
    },
    partial:
      'В суммы входят только каналы, по которым есть эта цифра; если это не все каналы, так и указано.',
    publishedOnly:
      'В число и список публикаций входят только посты, вышедшие через сервис публикации; размещённые напрямую в соцсети сюда не входят.',
    perChannel:
      'Просмотры, реакции и комментарии по каналам — это цифры, которые сообщает каждая площадка.',
    newest: (loaded, total) =>
      `Цифры по отдельным публикациям загружены для ${loaded} последних из ${total}.`,
    notLoaded:
      'Цифры по части отдельных публикаций не удалось загрузить вовремя.',
    followersSince: (date) =>
      `Подписчики считаются раз в день. Подсчёт начинается с ${date}, изменение посчитано с этого дня.`,
    followersLater: (list) =>
      `Подписчики считаются раз в день. По части каналов подсчёт начался позже начала периода, и изменение посчитано с этого момента: ${list}.`,
    meaning:
      '«Просмотры» — это сколько раз материалы увидели, а не сколько людей; каждая площадка считает просмотры по-своему.',
    utc: 'Дни считаются по времени UTC.',
  },
};
