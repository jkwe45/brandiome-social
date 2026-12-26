import type {
  PostFailureOutcome,
  PostFailureReason,
} from '../../database/prisma/channel-health/failure.types';

export type AlertLanguage = 'ru' | 'en';

export const alertLanguage = (value: unknown): AlertLanguage =>
  value === 'ru' ? 'ru' : 'en';

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};

// the text of a post as it reads, without its markup
export const plainText = (content: string, max: number) => {
  const text = content
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (found) => ENTITIES[found])
    .replace(/\s+/g, ' ')
    .trim();
  const letters = Array.from(text);
  return letters.length > max ? `${letters.slice(0, max - 1).join('')}…` : text;
};

const TEXTS = {
  en: {
    failedTitle: 'A post failed',
    channel: 'Channel',
    post: 'Post',
    planned: 'Planned for',
    reason: 'Reason',
    platform: 'The platform says',
    open: 'Open the post',
    openChannels: 'Open channel health',
    retry: 'Retry',
    reasons: {
      reconnect:
        'The channel lost access. Reconnect it, then publish the post again.',
      disabled: 'The channel is turned off. Turn it on, then retry.',
      rejected: 'The platform refused it. Change the post or the settings.',
      unconfirmed: 'The platform did not confirm the publication.',
      comments_failed: 'A comment of the post was not published.',
      unknown: 'Something went wrong while publishing.',
    },
    outcomes: {
      NOT_PUBLISHED: 'Nothing was published.',
      UNKNOWN:
        'The post may have been published. Check the account before publishing it again.',
      PARTIAL:
        'The main post is published. Do not publish it again, add what is missing on the platform.',
    },
    reconnectTitle: 'A channel is disconnected',
    reconnectText: 'Reconnect it, posts are not published until then.',
    expiringTitle: 'Access to a channel ends soon',
    expiringText: 'Reconnect the channel before the access ends.',
    until: 'Access ends',
    stuckTitle: 'A post is late',
    stuckText:
      'It is more than an hour past its time and is not published. Check the channel and the post.',
    test: 'This is a test message. Alerts about your posts will come here.',
    linked:
      'Done. Alerts about failed posts will come here. Send /stop to turn them off.',
    stopped: 'Alerts are turned off.',
    badCode: 'This link is no longer valid. Get a new one in the settings.',
    queued: 'Queued again.',
    refused: 'This post cannot be retried any more.',
    forbidden: 'You cannot retry this post.',
  },
  ru: {
    failedTitle: 'Пост не вышел',
    channel: 'Канал',
    post: 'Пост',
    planned: 'Запланирован на',
    reason: 'Причина',
    platform: 'Ответ площадки',
    open: 'Открыть пост',
    openChannels: 'Открыть состояние каналов',
    retry: 'Повторить',
    reasons: {
      reconnect:
        'Канал потерял доступ. Подключите его заново и опубликуйте пост ещё раз.',
      disabled: 'Канал выключен. Включите его и повторите.',
      rejected: 'Площадка отклонила запрос. Измените пост или настройки.',
      unconfirmed: 'Площадка не подтвердила публикацию.',
      comments_failed: 'Комментарий к посту не опубликован.',
      unknown: 'При публикации что-то пошло не так.',
    },
    outcomes: {
      NOT_PUBLISHED: 'Ничего не опубликовано.',
      UNKNOWN:
        'Пост мог опубликоваться. Проверьте аккаунт, прежде чем публиковать ещё раз.',
      PARTIAL:
        'Основной пост опубликован. Не публикуйте его повторно, добавьте недостающее на площадке.',
    },
    reconnectTitle: 'Канал отключился',
    reconnectText: 'Подключите его заново, до этого посты не выходят.',
    expiringTitle: 'Скоро закончится доступ к каналу',
    expiringText: 'Подключите канал заново, пока доступ действует.',
    until: 'Доступ действует до',
    stuckTitle: 'Пост задерживается',
    stuckText:
      'Прошло больше часа после времени публикации, а пост не вышел. Проверьте канал и пост.',
    test: 'Это проверочное сообщение. Сюда будут приходить уведомления о ваших постах.',
    linked:
      'Готово. Сюда будут приходить уведомления о невышедших постах. Чтобы отключить, отправьте /stop.',
    stopped: 'Уведомления отключены.',
    badCode: 'Эта ссылка больше не действует. Получите новую в настройках.',
    queued: 'Пост снова в очереди.',
    refused: 'Этот пост уже нельзя повторить.',
    forbidden: 'Вы не можете повторить этот пост.',
  },
};

export const texts = (language: unknown) => TEXTS[alertLanguage(language)];

export const formatTime = (
  date: Date,
  language: AlertLanguage,
  timeZone?: string | null
) => {
  const format = (zone: string) =>
    new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: zone,
      timeZoneName: 'short',
    }).format(date);
  try {
    return format(timeZone || 'UTC');
  } catch (err) {
    return format('UTC');
  }
};

const link = (url: string, text: string) =>
  `<a href="${escapeHtml(url).replace(/"/g, '&quot;')}">${text}</a>`;

export interface Recipient {
  language: AlertLanguage;
  timeZone?: string | null;
}

export interface AlertPost {
  channel: string;
  platform: string;
  content: string;
  publishDate: Date;
  url: string;
}

const postLines = (to: Recipient, post: AlertPost) => {
  const t = texts(to.language);
  return [
    `${t.channel}: ${escapeHtml(post.channel)} (${escapeHtml(post.platform)})`,
    `${t.post}: ${escapeHtml(plainText(post.content, 120))}`,
    `${t.planned}: ${formatTime(post.publishDate, to.language, to.timeZone)}`,
  ];
};

export const failureMessage = (
  to: Recipient,
  post: AlertPost,
  failure: {
    reason: PostFailureReason;
    outcome: PostFailureOutcome;
    detail?: string | null;
  }
) => {
  const t = texts(to.language);
  return [
    `<b>${t.failedTitle}</b>`,
    ...postLines(to, post),
    `${t.reason}: ${t.reasons[failure.reason] || t.reasons.unknown}`,
    ...(failure.detail
      ? [`${t.platform}: ${escapeHtml(plainText(failure.detail, 300))}`]
      : []),
    t.outcomes[failure.outcome],
    link(post.url, t.open),
  ].join('\n');
};

export const stuckMessage = (to: Recipient, post: AlertPost) => {
  const t = texts(to.language);
  return [
    `<b>${t.stuckTitle}</b>`,
    ...postLines(to, post),
    t.stuckText,
    link(post.url, t.open),
  ].join('\n');
};

export const channelMessage = (
  to: Recipient,
  channel: { name: string; platform: string; url: string; expiresAt?: Date }
) => {
  const t = texts(to.language);
  return [
    `<b>${channel.expiresAt ? t.expiringTitle : t.reconnectTitle}</b>`,
    `${t.channel}: ${escapeHtml(channel.name)} (${escapeHtml(
      channel.platform
    )})`,
    ...(channel.expiresAt
      ? [
          `${t.until}: ${formatTime(
            channel.expiresAt,
            to.language,
            to.timeZone
          )}`,
        ]
      : []),
    channel.expiresAt ? t.expiringText : t.reconnectText,
    link(channel.url, t.openChannels),
  ].join('\n');
};
