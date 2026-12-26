import { Injectable } from '@nestjs/common';
import {
  InlineButton,
  TelegramAlertsClient,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.client';
import { alertsToken } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.config';
import {
  alertLanguage,
  Recipient,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.messages';
import { AlertsRepository } from './alerts.repository';

export interface Alert {
  text: string;
  buttons?: InlineButton[];
}

@Injectable()
export class AlertDeliveryService {
  constructor(
    private _alertsRepository: AlertsRepository,
    private _client: TelegramAlertsClient
  ) {}

  async recipients(organizationId: string) {
    if (!alertsToken()) {
      return [];
    }
    const found = await this._alertsRepository.findRecipients(organizationId);
    // one person with two accounts gets one message
    return [...new Map(found.map((r) => [r.chatId, r])).values()].map((r) => ({
      chatId: r.chatId,
      language: alertLanguage(r.language),
      timeZone: r.timeZone,
    }));
  }

  async send(chatId: string, alert: Alert) {
    const answer = await this._client.sendMessage(
      chatId,
      alert.text,
      alert.buttons
    );
    // the bot was blocked
    if (answer.status === 403) {
      await this._alertsRepository.deleteLinksByChat(chatId);
    }
    return answer.ok;
  }

  async sendTo(
    recipients: (Recipient & { chatId: string })[],
    build: (to: Recipient) => Alert
  ) {
    await Promise.allSettled(
      recipients.map((to) => this.send(to.chatId, build(to)))
    );
  }
}
