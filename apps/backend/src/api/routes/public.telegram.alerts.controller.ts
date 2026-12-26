import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpException,
  Logger,
  OnModuleInit,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  TelegramUpdatesService,
  Update,
} from '@gitroom/nestjs-libraries/database/prisma/channel-health/telegram.updates.service';
import {
  alertsToken,
  isWebhookSecret,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.config';
import { TelegramAlertsWebhook } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.webhook';

// Updates of the alert bot, the secret header is the proof they are Telegram's
@ApiTags('Public')
@Controller('/public/telegram-alerts')
export class PublicTelegramAlertsController implements OnModuleInit {
  private _logger = new Logger(PublicTelegramAlertsController.name);

  constructor(
    private _updatesService: TelegramUpdatesService,
    private _webhook: TelegramAlertsWebhook
  ) {}

  onModuleInit() {
    void this._webhook.register().catch(() => {
      this._logger.error('Could not set the Telegram alerts webhook');
    });
  }

  @Post('/webhook')
  @HttpCode(200)
  async update(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() body: Record<string, unknown>
  ) {
    // not the forbidden exception of the app: that one signs the visitor out
    if (!alertsToken() || !isWebhookSecret(secret)) {
      throw new HttpException('Forbidden', 403);
    }
    // always 200 for Telegram, or it delivers the same update again and again
    try {
      await this._updatesService.handle(body as Update);
    } catch (err) {
      this._logger.error(
        `Could not handle a Telegram update: ${(err as Error)?.name}`
      );
    }
    return { ok: true };
  }
}
