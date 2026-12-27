// What automations tell people, stored and sent in English, shown in Russian.
// The same pairs are in the translation files (checked by a test)
export const AUTOMATION_TEXTS: Record<string, { key: string; ru: string }> = {
  'The automation was turned off': {
    key: 'run_reason_automation_off',
    ru: 'Автоматизацию выключили',
  },
  'Automations are turned off': {
    key: 'run_reason_all_off',
    ru: 'Автоматизации отключены',
  },
  'The post was deleted': {
    key: 'run_reason_post_deleted',
    ru: 'Пост удалён',
  },
  'The channel was deleted or disabled': {
    key: 'run_reason_channel_off',
    ru: 'Канал удалён или выключен',
  },
  'The channel must be reconnected': {
    key: 'run_reason_reconnect',
    ru: 'Канал нужно переподключить',
  },
  'The person asked to stop automated messages': {
    key: 'run_reason_stop',
    ru: 'Человек попросил не присылать автоматические сообщения',
  },
  'The channel must be reconnected to allow this automation': {
    key: 'run_reason_reconnect_permissions',
    ru: 'Переподключите канал, чтобы эта автоматизация могла отвечать',
  },
  'All the automation runs of this month were used': {
    key: 'run_reason_quota',
    ru: 'Запуски автоматизаций на этот месяц закончились',
  },
  'The comment was deleted or could not be confirmed': {
    key: 'run_reason_comment_gone',
    ru: 'Комментарий удалён или его не удалось проверить',
  },
  'The automation could not run, please try again later': {
    key: 'run_reason_could_not_run',
    ru: 'Автоматизация не сработала',
  },
  'The platform could not be reached, the next comment is tried again': {
    key: 'run_reason_unreachable',
    ru: 'Сеть не ответила, следующий комментарий попробуем снова',
  },
  'The daily limit of automatic replies of this channel is reached': {
    key: 'run_reason_daily_cap',
    ru: 'Достигнут дневной лимит автоответов этого канала',
  },
  'The comment was already answered': {
    key: 'run_reason_answered',
    ru: 'На комментарий уже ответили',
  },
  'This comment cannot be replied to': {
    key: 'run_reason_cannot_reply',
    ru: 'На этот комментарий нельзя ответить',
  },
  'The automation has no public reply': {
    key: 'run_reason_no_reply',
    ru: 'В автоматизации нет ответа на комментарий',
  },
  'The reply is too long for this network': {
    key: 'run_reason_too_long',
    ru: 'Ответ слишком длинный для этой сети',
  },
  'The reply could not be sent': {
    key: 'run_reason_send_failed',
    ru: 'Не удалось отправить ответ',
  },
  'Threads access token expired': {
    key: 'run_reason_threads_token',
    ru: 'Доступ к Threads истёк, переподключите канал',
  },
  'Replying needs the threads_manage_replies permission, reconnect this channel': {
    key: 'run_reason_threads_permission',
    ru: 'Нет разрешения на ответы в Threads, переподключите канал',
  },
  'Threads limit reached, try again later': {
    key: 'run_reason_threads_limit',
    ru: 'Достигнут лимит Threads, попробуйте позже',
  },
  'Threads refused the request': {
    key: 'run_reason_threads_refused',
    ru: 'Threads отклонил запрос',
  },
  'Threads could not prepare the reply': {
    key: 'run_reason_threads_prepare',
    ru: 'Threads не смог подготовить ответ',
  },
  'Could not reach Threads': {
    key: 'run_reason_threads_unreachable',
    ru: 'Threads не отвечает',
  },
  'Threads did not confirm the reply, check the post before sending it again': {
    key: 'run_reason_threads_uncertain',
    ru: 'Threads не подтвердил ответ, проверьте пост',
  },
  'YouTube rejected the access of this channel': {
    key: 'run_reason_youtube_access',
    ru: 'YouTube отклонил доступ, переподключите канал',
  },
  'The YouTube daily limit is used up, try again tomorrow': {
    key: 'run_reason_youtube_limit',
    ru: 'Дневной лимит YouTube исчерпан',
  },
  'YouTube did not grant the permission for comments, reconnect this channel': {
    key: 'run_reason_youtube_permission',
    ru: 'Нет разрешения на комментарии в YouTube, переподключите канал',
  },
  'YouTube refused the request': {
    key: 'run_reason_youtube_refused',
    ru: 'YouTube отклонил запрос',
  },
  'YouTube did not confirm the reply, check the video before sending it again': {
    key: 'run_reason_youtube_uncertain',
    ru: 'YouTube не подтвердил ответ, проверьте видео',
  },
  'the channel is missing the permissions of this automation, reconnect it to allow replies and private messages': {
    key: 'notice_reason_permissions',
    ru: 'у канала нет нужных разрешений, переподключите его, чтобы разрешить ответы и личные сообщения',
  },
  'all the automation runs of this month were used, upgrade the subscription to reach more people': {
    key: 'notice_reason_quota',
    ru: 'запуски автоматизаций на этот месяц закончились, перейдите на тариф побольше',
  },
  'the platform did not accept the subscription to its comments, reconnect the channel to allow automations': {
    key: 'notice_reason_subscribe',
    ru: 'сеть не приняла подписку на комментарии, переподключите канал',
  },
  'Automations are not available yet': {
    key: 'automation_error_unavailable',
    ru: 'Автоматизации пока недоступны',
  },
  'Automations are not included in your subscription. Please upgrade your subscription to use automations.': {
    key: 'automation_error_plan',
    ru: 'Автоматизаций нет в вашем тарифе. Перейдите на тариф побольше.',
  },
  'Automation not found': {
    key: 'automation_error_not_found',
    ru: 'Автоматизация не найдена',
  },
  'The platform of an automation can not be changed': {
    key: 'automation_error_platform_change',
    ru: 'Сеть автоматизации нельзя изменить',
  },
  'This platform does not support automations': {
    key: 'automation_error_platform',
    ru: 'Эта сеть не поддерживает автоматизации',
  },
  'Name is required': {
    key: 'automation_error_name',
    ru: 'Введите название',
  },
  'Add at least one keyword': {
    key: 'add_at_least_one_keyword',
    ru: 'Добавьте хотя бы одно ключевое слово',
  },
  'Add a reply, a private message or both': {
    key: 'add_a_reply_or_a_private_message',
    ru: 'Добавьте ответ, личное сообщение или и то и другое',
  },
};

export const automationText = (english: string) =>
  Object.prototype.hasOwnProperty.call(AUTOMATION_TEXTS, english)
    ? AUTOMATION_TEXTS[english]
    : undefined;

export const automationTextRu = (english: string) =>
  automationText(english)?.ru || english;
