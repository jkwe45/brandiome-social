import { Injectable, Logger } from '@nestjs/common';
import { TelegramAlertsClient } from './telegram.alerts.client';
import { alertsToken, webhookSecret } from './telegram.alerts.config';

const ATTEMPTS = 5;
const PAUSE = 60 * 1000;

@Injectable()
export class TelegramAlertsWebhook {
  private _logger = new Logger(TelegramAlertsWebhook.name);

  constructor(private _client: TelegramAlertsClient) {}

  // safe to repeat. Never awaited by the start of the app: Telegram may be away
  async register(attempt = 1): Promise<void> {
    const backend = process.env.NEXT_PUBLIC_BACKEND_URL;
    if (!alertsToken()) {
      return;
    }
    if (!backend?.startsWith('https://')) {
      this._logger.warn(
        'Telegram alerts need an https NEXT_PUBLIC_BACKEND_URL, no webhook set'
      );
      return;
    }

    const answer = await this._client.call('setWebhook', {
      url: `${backend.replace(/\/$/, '')}/public/telegram-alerts/webhook`,
      secret_token: webhookSecret(),
      allowed_updates: ['message', 'callback_query'],
    });
    if (!answer.ok && attempt < ATTEMPTS) {
      setTimeout(() => void this.register(attempt + 1), PAUSE).unref();
    }
  }
}
