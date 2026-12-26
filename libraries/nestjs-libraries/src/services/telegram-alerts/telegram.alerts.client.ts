import { Injectable, Logger } from '@nestjs/common';
import { alertsToken } from './telegram.alerts.config';

const TIMEOUT = 5_000;

export interface InlineButton {
  text: string;
  callback_data: string;
}

export interface TelegramAnswer<T = unknown> {
  ok: boolean;
  // 0 when Telegram was not reached
  status: number;
  result?: T;
}

// Never throws and never logs the token or a chat id
@Injectable()
export class TelegramAlertsClient {
  private _logger = new Logger(TelegramAlertsClient.name);
  private _username?: string;

  async call<T = unknown>(
    method: string,
    body: Record<string, unknown> = {}
  ): Promise<TelegramAnswer<T>> {
    const token = alertsToken();
    if (!token) {
      return { ok: false, status: 0 };
    }

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/${method}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: T;
      };
      if (!data.ok) {
        this._logger.warn(`Telegram ${method} answered ${response.status}`);
      }
      return { ok: !!data.ok, status: response.status, result: data.result };
    } catch (err) {
      // only the class of the error: its message can carry the address
      this._logger.warn(
        `Telegram ${method} failed: ${(err as Error)?.name || 'Error'}`
      );
      return { ok: false, status: 0 };
    }
  }

  // the text is HTML: whatever comes from a user is escaped by the caller
  sendMessage(chatId: string, text: string, buttons?: InlineButton[]) {
    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...(buttons?.length
        ? { reply_markup: { inline_keyboard: [buttons] } }
        : {}),
    });
  }

  async botUsername() {
    if (!this._username) {
      const me = await this.call<{ username?: string }>('getMe');
      this._username = me.result?.username;
    }
    return this._username;
  }
}
