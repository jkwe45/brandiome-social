import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { TelegramAlertsClient } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.client';
import { alertsToken } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.config';
import {
  AlertLanguage,
  texts,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.messages';
import { AlertDeliveryService } from './alert.delivery.service';
import { AlertsRepository } from './alerts.repository';

const CODE_LIFETIME = 15 * 60 * 1000;
const TESTS_PER_WINDOW = 3;
const TEST_WINDOW_SECONDS = 600;

export const hashCode = (code: string) =>
  createHash('sha256').update(code).digest('hex');

@Injectable()
export class TelegramLinkService {
  constructor(
    private _repository: AlertsRepository,
    private _client: TelegramAlertsClient,
    private _delivery: AlertDeliveryService
  ) {}

  async status(userId: string) {
    const available = !!alertsToken();
    const link = available ? await this._repository.findLink(userId) : null;
    return { available, linked: !!link, username: link?.username || null };
  }

  async createLink(userId: string, language: AlertLanguage) {
    this.assertAvailable();
    const bot = await this._client.botUsername();
    if (!bot) {
      throw new ServiceUnavailableException('Telegram is not reachable');
    }

    // 43 characters, Telegram allows 64 in a start parameter
    const code = randomBytes(32).toString('base64url');
    await this._repository.saveCode({
      codeHash: hashCode(code),
      userId,
      language,
      expiresAt: new Date(Date.now() + CODE_LIFETIME),
    });
    return { url: `https://t.me/${bot}?start=${code}` };
  }

  async unlink(userId: string) {
    await this._repository.deleteUserData(userId);
    return { ok: true };
  }

  async test(userId: string) {
    this.assertAvailable();
    const link = await this._repository.findLink(userId);
    if (!link) {
      throw new ConflictException('Telegram is not linked');
    }

    const key = `telegram-alerts-test:${userId}`;
    const count = await ioRedis.incr(key);
    if (count === 1) {
      await ioRedis.expire(key, TEST_WINDOW_SECONDS);
    }
    if (count > TESTS_PER_WINDOW) {
      throw new HttpException('Too many test messages, try later', 429);
    }

    if (
      !(await this._delivery.send(link.chatId, {
        text: texts(link.language).test,
      }))
    ) {
      throw new ServiceUnavailableException('The message was not delivered');
    }
    return { ok: true };
  }

  private assertAvailable() {
    if (!alertsToken()) {
      throw new NotFoundException('Telegram alerts are not available');
    }
  }
}
