import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Logger } from '@nestjs/common';

let warnedAboutSameToken = false;

// the bot token, or nothing: the feature is off then
export const alertsToken = () => {
  const token = process.env.TELEGRAM_ALERTS_TOKEN;
  if (!token) {
    return undefined;
  }
  // a webhook on the publishing bot would break connecting channels
  if (token === process.env.TELEGRAM_TOKEN) {
    if (!warnedAboutSameToken) {
      warnedAboutSameToken = true;
      new Logger('TelegramAlerts').error(
        'TELEGRAM_ALERTS_TOKEN must be another bot than TELEGRAM_TOKEN, the alerts are off'
      );
    }
    return undefined;
  }
  return token;
};

export const webhookSecret = () =>
  createHmac('sha256', process.env.JWT_SECRET!)
    .update('telegram-alerts-webhook')
    .digest('hex');

// hashed first, so the comparison takes the same time for any length
const digest = (value: string) => createHash('sha256').update(value).digest();

export const isWebhookSecret = (received: unknown) =>
  typeof received === 'string' &&
  timingSafeEqual(digest(received), digest(webhookSecret()));
