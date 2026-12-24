import { HttpException } from '@nestjs/common';
import {
  PaymentPlatform,
  PaymentProviderAbstract,
} from '@gitroom/nestjs-libraries/services/payment/payment.provider.interface';

export const PAYMENTS_UNAVAILABLE = 'Payments are not available yet';

// Stands in for the web provider while billing is on and none is configured, so
// no billing endpoint reaches for a provider that is not there. It is not
// registered: it can never own a subscription or receive a webhook
export class UnavailablePaymentProvider extends PaymentProviderAbstract {
  platform: PaymentPlatform = 'web';

  validateWebhook(): never {
    return this.notSupported();
  }

  async processWebhook(): Promise<never> {
    return this.notSupported();
  }

  protected override notSupported(): never {
    throw new HttpException(PAYMENTS_UNAVAILABLE, 400);
  }

  override async cancelAllSubscriptions() {
    return;
  }

  override async getInvoices() {
    return [] as never[];
  }

  override async getPackages() {
    return [] as never[];
  }
}
