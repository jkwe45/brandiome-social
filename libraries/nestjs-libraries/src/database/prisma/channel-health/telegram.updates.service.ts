import { HttpException, Injectable } from '@nestjs/common';
import { TelegramAlertsClient } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.client';
import {
  alertLanguage,
  texts,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.messages';
import { AlertDeliveryService } from './alert.delivery.service';
import { AlertsRepository } from './alerts.repository';
import { ChannelHealthRepository } from './channel.health.repository';
import { FailureRetryService } from './failure.retry.service';
import { hashCode } from './telegram.link.service';

interface Chat {
  id?: number;
  type?: string;
}

interface Sender {
  id?: number;
  username?: string;
  language_code?: string;
}

interface Message {
  message_id?: number;
  chat?: Chat;
  from?: Sender;
  text?: string;
  entities?: unknown[];
}

export interface Update {
  message?: Message;
  callback_query?: {
    id?: string;
    from?: Sender;
    message?: Message;
    data?: string;
  };
}

@Injectable()
export class TelegramUpdatesService {
  constructor(
    private _alertsRepository: AlertsRepository,
    private _healthRepository: ChannelHealthRepository,
    private _retryService: FailureRetryService,
    private _delivery: AlertDeliveryService,
    private _client: TelegramAlertsClient
  ) {}

  // the caller has checked that the update comes from Telegram
  async handle(update: Update | undefined) {
    if (update?.callback_query) {
      return this.callback(update.callback_query);
    }
    return this.message(update?.message);
  }

  // groups and channels are ignored: an alert is for one person
  private async message(message: Message | undefined) {
    if (message?.chat?.type !== 'private' || typeof message.text !== 'string') {
      return;
    }
    const chatId = String(message.chat.id);
    const language = alertLanguage(message.from?.language_code);
    const [command, code] = message.text.trim().split(/\s+/);

    if (command === '/stop') {
      await this._alertsRepository.deleteLinksByChat(chatId);
      await this._delivery.send(chatId, { text: texts(language).stopped });
      return;
    }
    if (command !== '/start' || !code) {
      return;
    }

    const found = await this._alertsRepository.consumeCode(hashCode(code));
    if (!found) {
      // a repeated delivery of a good /start must not look like a failure
      const linked = (await this._alertsRepository.findLinksByChat(chatId))[0];
      await this._delivery.send(chatId, {
        text: texts(linked?.language || language)[
          linked ? 'linked' : 'badCode'
        ],
      });
      return;
    }

    await this._alertsRepository.saveLink({
      userId: found.userId,
      chatId,
      username: message.from?.username || null,
      language: found.language,
    });
    await this._delivery.send(chatId, { text: texts(found.language).linked });
  }

  private async callback(query: NonNullable<Update['callback_query']>) {
    const { message, from, data, id } = query;
    const [action, failureId] = String(data || '').split(':');
    if (
      action !== 'retry' ||
      !failureId ||
      message?.chat?.type !== 'private' ||
      message.chat.id !== from?.id
    ) {
      return;
    }

    const chatId = String(message.chat.id);
    const links = await this._alertsRepository.findLinksByChat(chatId);
    const failure = await this._healthRepository.findFailure(failureId);
    // the post may have moved since the alert: both channels must be theirs
    const target =
      failure &&
      (await this._healthRepository.findPost(
        failure.organizationId,
        failure.postId
      ));
    const channelIds = [
      ...new Set(
        [failure?.integrationId, target?.integration.id].filter(
          (value): value is string => !!value
        )
      ),
    ];
    let userId: string | undefined;
    for (const link of failure ? links : []) {
      if (
        await this._alertsRepository.isMember(
          link.userId,
          failure!.organizationId,
          channelIds
        )
      ) {
        userId = link.userId;
      }
    }

    const t = texts(links[0]?.language || from?.language_code);
    if (!failure || !userId) {
      await this.answer(id, t.forbidden);
      return;
    }

    const result = failure.retriedAt
      ? t.queued
      : await this._retryService
          .retry(failure.organizationId, failure.id, userId)
          .then(() => t.queued)
          .catch(async (err) => {
            if (!(err instanceof HttpException)) {
              throw err;
            }
            // the other tap of a double tap won: the post is in the queue
            const post = await this._healthRepository.findPost(
              failure.organizationId,
              failure.postId
            );
            return post?.state === 'QUEUE' ? t.queued : t.refused;
          });

    await this.answer(id, result);
    // without reply_markup the button goes away. The entities keep the link to
    // the post, their offsets hold because the result comes last
    await this._client.call('editMessageText', {
      chat_id: chatId,
      message_id: message.message_id,
      text: `${message.text || ''}\n\n${result}`,
      entities: message.entities || [],
      link_preview_options: { is_disabled: true },
    });
  }

  private answer(id: string | undefined, text: string) {
    return this._client.call('answerCallbackQuery', {
      callback_query_id: id,
      text,
    });
  }
}
