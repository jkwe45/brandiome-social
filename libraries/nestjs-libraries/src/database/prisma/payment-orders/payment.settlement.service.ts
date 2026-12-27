import { Injectable, Logger } from '@nestjs/common';
import { PaymentOrder } from '@prisma/client';
import {
  planAccess,
  replaceAccessIn,
} from '@gitroom/nestjs-libraries/database/prisma/access/access.repository';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import type {
  PayCurrency,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { decideGrant } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.rules';
import type { PaymentEvent } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.webhook';
import { ReferralRewardService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.reward.service';
import { OrderTx, PaymentOrderRepository } from './payment.order.repository';

type Outcome = 'granted' | 'review' | 'paid_twice' | 'nothing';

// What a signed notification does to its order
@Injectable()
export class PaymentSettlementService {
  private _logger = new Logger('Prodamus');

  constructor(
    private _orders: PaymentOrderRepository,
    private _limitsService: LimitsService,
    private _accessService: AccessService,
    private _notificationService: NotificationService,
    private _referralRewards: ReferralRewardService
  ) {}

  async apply(event: PaymentEvent) {
    const order = event.orderId
      ? await this._orders.findById(event.orderId)
      : null;
    if (!order) {
      this._logger.warn(`Notification for an unknown order ${event.orderId}`);
      return;
    }
    if (event.status !== 'success') {
      await this._orders.fail(order.id);
      return;
    }

    const before = await this._limitsService.get(order.organizationId);
    const { outcome, reason } = await this._orders.transaction((tx) =>
      this.settle(tx, order.id, event)
    );

    // the money and the plan are saved, what follows must not undo the answer
    if (outcome === 'granted') {
      // not waited for: the hourly job makes what this one misses
      this._referralRewards
        .rewardOrder(order.id)
        .catch(() =>
          this._logger.error(`Could not reward the order ${order.id}`)
        );
      await this.applyLimits(order, before);
    }
    if (outcome === 'review' || outcome === 'paid_twice') {
      await this.tellAdmin(order, event, reason!);
    }
  }

  private async settle(
    tx: OrderTx,
    id: string,
    event: PaymentEvent
  ): Promise<{ outcome: Outcome; reason?: string }> {
    const order = await this._orders.lockOrder(tx, id);
    if (order.status === 'PAID' || order.status === 'REVIEW') {
      // a repeat carries the same number, another one is another payment
      return order.providerOrderId &&
        event.providerOrderId &&
        order.providerOrderId !== event.providerOrderId
        ? { outcome: 'paid_twice', reason: 'paid_twice' }
        : { outcome: 'nothing' };
    }

    return this.pay(tx, order, event);
  }

  // a first payment of an order: the plan is given, or left to a person
  private async pay(
    tx: OrderTx,
    order: PaymentOrder,
    event: PaymentEvent
  ): Promise<{ outcome: Outcome; reason?: string }> {
    const now = new Date();
    const state = await this._orders.lockOrganization(
      tx,
      order.organizationId,
      now
    );
    const taken =
      !!event.providerOrderId &&
      (await this._orders.providerOrderTaken(
        tx,
        event.providerOrderId,
        order.id
      ));
    const paid = {
      paidAt: now,
      providerOrderId: taken ? null : event.providerOrderId,
      receiptUrl: event.receiptUrl,
    };
    const review = async (reason: string) => {
      await this._orders.update(tx, order.id, {
        ...paid,
        status: 'REVIEW',
        reviewReason: reason,
      });
      return { outcome: 'review' as const, reason };
    };

    const mismatch =
      (event.amount !== order.amount && 'amount') ||
      (event.currency !== order.currency && 'currency') ||
      (taken && 'provider_order_taken');
    if (mismatch) {
      return review(mismatch);
    }

    const plan = order.plan as SoldPlan;
    const currency = order.currency as PayCurrency;
    const decision = decideGrant(
      { plan, period: order.period, currency },
      state,
      now
    );
    if ('review' in decision) {
      return review(decision.review);
    }

    const grant = await replaceAccessIn(
      tx,
      order.organizationId,
      planAccess(plan, decision.expiresAt, `Prodamus, order ${order.id}`),
      order.userId
    );
    await this._orders.update(tx, order.id, {
      ...paid,
      status: 'PAID',
      accessGrantId: grant.id,
      coversUntil: decision.expiresAt,
    });
    return { outcome: 'granted' };
  }

  // the limits themselves come from the grant, this turns channels and members
  // on or off to match
  private async applyLimits(
    order: PaymentOrder,
    before: Awaited<ReturnType<LimitsService['get']>>
  ) {
    try {
      await this._accessService.applyChange(order.organizationId, before);
    } catch (err) {
      this._logger.error(`Could not apply the limits of order ${order.id}`);
    }
  }

  // ids and sums only
  private async tellAdmin(
    order: PaymentOrder,
    event: PaymentEvent,
    reason: string
  ) {
    this._logger.warn(`Order ${order.id} needs a look: ${reason}`);
    const sum = (amount: number | null, currency: string) =>
      amount === null
        ? 'unreadable'
        : `${(amount / 100).toFixed(2)} ${currency}`;
    try {
      await this._notificationService.sendEmail(
        // the sender address may well have no mailbox behind it
        process.env.BILLING_ADMIN_EMAIL || process.env.EMAIL_FROM_ADDRESS!,
        'A payment needs a look',
        `Order ${order.id}, organization ${
          order.organizationId
        }: ${reason}. Expected ${sum(
          order.amount,
          order.currency
        )}, received ${sum(
          event.amount,
          /^[a-z]{3}$/.test(event.currency) ? event.currency : ''
        )}.`
      );
    } catch (err) {
      this._logger.error(`Could not write about order ${order.id}`);
    }
  }
}
