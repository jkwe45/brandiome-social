import { HttpException, Logger } from '@nestjs/common';
import {
  PaymentPlatform,
  PaymentProvider,
  PaymentProviderAbstract,
} from '@gitroom/nestjs-libraries/services/payment/payment.provider.interface';
import { PaymentSettlementService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.settlement.service';
import { PRODAMUS_PROVIDER } from './prodamus.config';
import { PaymentEvent, readNotification } from './prodamus.webhook';

const STATUSES = ['success', 'order_canceled', 'order_denied'];

// One-time payments: it takes notifications and nothing else. No subscription
// is ever its own, so there is nothing to cancel or manage
@PaymentProvider({ provider: PRODAMUS_PROVIDER })
export class ProdamusProvider extends PaymentProviderAbstract {
  platform: PaymentPlatform = 'web';
  override readonly canBeDefault = false;

  private _logger = new Logger('Prodamus');

  constructor(private _settlementService: PaymentSettlementService) {
    super();
  }

  validateWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>
  ) {
    return readNotification(rawBody, headers);
  }

  async processWebhook(event: PaymentEvent) {
    if (event.isTest) {
      this._logger.log(`Test payment of order ${event.orderId}, nothing given`);
    } else if (!STATUSES.includes(event.status)) {
      this._logger.warn(`Unknown payment status of order ${event.orderId}`);
    } else {
      try {
        await this._settlementService.apply(event);
      } catch (err) {
        // anything but 200 is sent again
        this._logger.error(
          `Could not process order ${event.orderId}: ${
            (err as { code?: string }).code || (err as Error).name
          }`
        );
        throw new HttpException('Temporary error', 500);
      }
    }
    return { message: 'OK' };
  }

  override async cancelAllSubscriptions() {
    return;
  }
}
