import { HttpException, Injectable, Logger } from '@nestjs/common';
import { REFERRAL, referralsMode } from '@gitroom/helpers/utils/referral';
import { ReferralRepository } from './referral.repository';
import { rewardAmount, selfReferral } from './referral.rules';

const DAY = 24 * 60 * 60 * 1000;
const BATCH = 500;
// a payment noticed late is still counted this long after the window closed
const LATE_DAYS = 90;

// What paid orders earn, and what a refund takes back
@Injectable()
export class ReferralRewardService {
  private _logger = new Logger('Referrals');

  constructor(private _referrals: ReferralRepository) {}

  // Safe to call any number of times, for any order
  async rewardOrder(orderId: string) {
    if (referralsMode() !== 'off') {
      await this.create(orderId);
    }
  }

  private async create(orderId: string) {
    const order = await this._referrals.order(orderId);
    if (order?.status !== 'PAID' || !order.paidAt) {
      return;
    }
    const attribution = await this._referrals.attributionOf(
      order.organizationId
    );
    if (
      !attribution ||
      order.paidAt < attribution.registeredAt ||
      order.paidAt >= attribution.endsAt
    ) {
      return;
    }
    const partner = await this._referrals.partnerById(attribution.partnerId);
    const amount = rewardAmount(order.amount);
    if (
      !partner ||
      partner.disabledAt ||
      !amount ||
      !(await this._referrals.organizationActive(partner.organizationId))
    ) {
      return;
    }

    const [own, invited] = await Promise.all([
      this._referrals.members(partner.organizationId),
      this._referrals.members(order.organizationId),
    ]);
    await this._referrals.addOrderEntry({
      partnerId: partner.id,
      attributionId: attribution.id,
      orderId: order.id,
      kind: 'REWARD',
      currency: order.currency,
      amount,
      availableAt: new Date(order.paidAt.getTime() + REFERRAL.holdDays * DAY),
      rejectReason:
        attribution.rejectReason || selfReferral(own, invited, order.userId),
    });
  }

  // Run on a schedule: makes the rewards nobody made when the order was paid.
  // Rewards become available by their date, nothing has to be moved
  async sync(partnerId?: string) {
    if (referralsMode() === 'off') {
      return;
    }
    const after = new Date(Date.now() - LATE_DAYS * DAY);
    let cursor: string | undefined;
    for (;;) {
      const rows = await this._referrals.attributionsEndingAfter(
        after,
        BATCH,
        cursor,
        partnerId
      );
      if (!rows.length) {
        return;
      }
      const orders = await this._referrals.unrewardedOrders(
        rows.map((row) => row.organizationId)
      );
      for (const id of orders) {
        try {
          await this.rewardOrder(id);
        } catch (err) {
          this._logger.error(`Could not reward the order ${id}`);
        }
      }
      cursor = rows[rows.length - 1].id;
    }
  }

  // The money of an order went back to its buyer. Also with the programme off,
  // or a reward made later would not know of it
  async refund(orderId: string, adminId: string) {
    await this.create(orderId);
    const order = await this._referrals.order(orderId);
    const attribution =
      order && (await this._referrals.attributionOf(order.organizationId));
    const done =
      !!attribution &&
      (await this._referrals.transaction(async (tx) => {
        await this._referrals.lockPartner(tx, attribution.partnerId);
        const reward = await this._referrals.rewardOfOrder(tx, orderId);
        if (!reward) {
          return false;
        }
        await this._referrals.addOrderEntry(
          {
            partnerId: reward.partnerId,
            attributionId: reward.attributionId,
            orderId,
            kind: 'REFUND',
            currency: reward.currency,
            amount: -reward.amount,
            // cancels in the same bucket, pending or available
            availableAt: reward.availableAt,
            rejectReason: reward.rejectReason,
            createdById: adminId,
          },
          tx
        );
        return true;
      }));
    if (!done) {
      throw new HttpException('This order earned no reward', 404);
    }
    return { refunded: true };
  }
}
