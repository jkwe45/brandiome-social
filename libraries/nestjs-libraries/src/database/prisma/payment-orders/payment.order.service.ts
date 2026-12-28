import { HttpException, Injectable } from '@nestjs/common';
import { planPrice } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { ProdamusOrderDto } from '@gitroom/nestjs-libraries/dtos/billing/prodamus.order.dto';
import { PAYMENTS_UNAVAILABLE } from '@gitroom/nestjs-libraries/services/payment/unavailable.payment.provider';
import { buildCheckout } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.checkout';
import {
  canBuy,
  prodamusConfig,
} from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.config';
import { hostedOrder } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.hosted.order';
import { decideGrant } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.rules';
import { PaymentOrderRepository } from './payment.order.repository';

const MAX_ORDERS_A_DAY = 20;
const DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class PaymentOrderService {
  constructor(private _orders: PaymentOrderRepository) {}

  async create(
    organizationId: string,
    user: { id: string; isSuperAdmin?: boolean },
    body: ProdamusOrderDto,
    site?: string
  ) {
    const config = prodamusConfig();
    if (!config || !canBuy(user)) {
      throw new HttpException(PAYMENTS_UNAVAILABLE, 400);
    }

    const order = await this._orders.transaction(async (tx) => {
      const now = new Date();
      const state = await this._orders.lockOrganization(
        tx,
        organizationId,
        now
      );
      const since = new Date(now.getTime() - DAY);
      if (
        (await this._orders.countSince(tx, organizationId, since)) >=
        MAX_ORDERS_A_DAY
      ) {
        throw new HttpException('Too many orders, try again tomorrow', 429);
      }

      const decision = decideGrant(body, state, now);
      if ('review' in decision) {
        throw new HttpException(
          {
            message: 'This plan cannot be bought now',
            reason: decision.review,
          },
          409
        );
      }

      return this._orders.create(tx, {
        organizationId,
        userId: user.id,
        plan: body.plan,
        period: body.period,
        amount: planPrice(body.plan, body.period, body.currency),
        currency: body.currency,
        language: body.language,
      });
    });

    const checkout = buildCheckout(config, order, site);
    // after the commit: the organization is not locked while Prodamus answers
    return {
      id: order.id,
      ...checkout,
      ...(config.widget ? { hosted: await hostedOrder(checkout) } : {}),
    };
  }

  async list(organizationId: string, id?: string) {
    const [order, orders] = await Promise.all([
      id ? this._orders.findForOrganization(organizationId, id) : null,
      this._orders.history(organizationId),
    ]);
    return { order, orders };
  }
}
