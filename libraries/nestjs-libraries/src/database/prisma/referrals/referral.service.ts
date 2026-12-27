import { HttpException, Injectable, Logger } from '@nestjs/common';
import {
  isReferralCode,
  REFERRAL,
  referralsMode,
} from '@gitroom/helpers/utils/referral';
import { siteOrigin } from '@gitroom/helpers/subdomain/site';
import {
  planAccess,
  replaceAccessIn,
} from '@gitroom/nestjs-libraries/database/prisma/access/access.repository';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { PaymentOrderRepository } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.order.repository';
import {
  PAY_CURRENCIES,
  planPrice,
  SOLD_PLANS,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { RedeemReferralDto } from '@gitroom/nestjs-libraries/dtos/referrals/redeem.referral.dto';
import { isBillingEnabled } from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { ReferralRepository } from './referral.repository';
import { ReferralRewardService } from './referral.reward.service';
import {
  addMonths,
  makeCode,
  redemptionEnd,
  selfReferral,
} from './referral.rules';

const LIST_SIZE = 100;
const PAGE_SIZE = 20;

type Entries = Awaited<ReturnType<ReferralRepository['entries']>>;
type Attributions = Awaited<ReturnType<ReferralRepository['attributions']>>;

const refundedOrders = (entries: Entries) =>
  new Set(entries.filter((e) => e.kind === 'REFUND').map((e) => e.orderId));

// per currency, always summed from the ledger
const sumsOf = (entries: Entries, now: Date) =>
  [...new Set(entries.map((entry) => entry.currency))]
    .sort()
    .map((currency) => {
      const total = (match: (entry: Entries[number]) => boolean) =>
        entries
          .filter((e) => e.currency === currency && match(e))
          .reduce((sum, e) => sum + e.amount, 0);
      return {
        currency,
        pending: total((e) => !e.rejectReason && e.availableAt > now),
        available: total((e) => !e.rejectReason && e.availableAt <= now),
        rejected: total((e) => !!e.rejectReason),
      };
    });

// which of these invited organizations have a reward that stands
const payingOf = (entries: Entries, attributions: Attributions) => {
  const refunded = refundedOrders(entries);
  const paid = new Set(
    entries
      .filter(
        (e) =>
          e.kind === 'REWARD' && !e.rejectReason && !refunded.has(e.orderId)
      )
      .map((e) => e.attributionId)
  );
  return new Set(attributions.map((a) => a.id).filter((id) => paid.has(id)));
};

@Injectable()
export class ReferralService {
  private _logger = new Logger('Referrals');

  constructor(
    private _referrals: ReferralRepository,
    private _rewards: ReferralRewardService,
    private _orders: PaymentOrderRepository,
    private _limitsService: LimitsService,
    private _accessService: AccessService
  ) {}

  // a code whose visit is remembered
  async isKnown(code: unknown) {
    return !!(await this.activePartner(code));
  }

  private async activePartner(code: unknown) {
    if (referralsMode() === 'off' || !isReferralCode(code)) {
      return null;
    }
    const partner = await this._referrals.partnerByCode(code);
    return partner &&
      !partner.disabledAt &&
      (await this._referrals.organizationActive(partner.organizationId))
      ? partner
      : null;
  }

  // For an organization that was just registered, never for an existing one
  async attribute(organizationId: string, code: unknown) {
    const partner = await this.activePartner(code);
    if (!partner || partner.organizationId === organizationId) {
      return;
    }
    const [own, invited] = await Promise.all([
      this._referrals.members(partner.organizationId),
      this._referrals.members(organizationId),
    ]);
    const now = new Date();
    await this._referrals.addAttribution({
      partnerId: partner.id,
      organizationId,
      registeredAt: now,
      endsAt: addMonths(now, REFERRAL.months),
      rejectReason: selfReferral(own, invited),
    });
  }

  private async partnerOf(organizationId: string) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const partner = await this._referrals.partnerOfOrganization(
        organizationId
      );
      if (partner) {
        return partner;
      }
      await this._referrals.addPartner(organizationId, makeCode());
    }
    throw new HttpException('Try again', 503);
  }

  // What the partner sees: of the invited only a date and whether they paid
  async dashboard(organizationId: string, host?: string) {
    const partner = await this.partnerOf(organizationId);
    const [entries, attributions] = await Promise.all([
      this._referrals.entries([partner.id]),
      this._referrals.attributions([partner.id]),
    ]);
    const now = new Date();
    const own = entries.filter((entry) => !entry.rejectReason);
    const paying = payingOf(entries, attributions);

    return {
      code: partner.code,
      link: `${siteOrigin(host)?.replace(/\/+$/, '')}/r/${partner.code}`,
      disabled: !!partner.disabledAt,
      percent: REFERRAL.percent,
      months: REFERRAL.months,
      holdDays: REFERRAL.holdDays,
      maxRedeemMonths: REFERRAL.maxRedeemMonths,
      prices: Object.fromEntries(
        PAY_CURRENCIES.map((currency) => [
          currency,
          Object.fromEntries(
            SOLD_PLANS.map((plan) => [
              plan,
              planPrice(plan, 'MONTHLY', currency),
            ])
          ),
        ])
      ),
      balances: sumsOf(own, now).map(({ currency, pending, available }) => ({
        currency,
        pending,
        available,
      })),
      registrations: attributions.length,
      paying: paying.size,
      invited: attributions.slice(0, LIST_SIZE).map((row) => ({
        date: row.registeredAt,
        paid: paying.has(row.id),
      })),
      history: own.slice(0, LIST_SIZE).map((entry) => ({
        date: entry.createdAt,
        kind: entry.kind,
        amount: entry.amount,
        currency: entry.currency,
        pending: entry.availableAt > now,
        plan: entry.plan,
        months: entry.months,
      })),
    };
  }

  // The balance becomes months of a plan, by the rules of a purchase. Not a
  // payment order, so it earns nobody a reward
  async redeem(
    organizationId: string,
    userId: string,
    body: RedeemReferralDto
  ) {
    const { plan, months, currency } = body;
    // nothing else may reach the price: a negative one would add money
    if (
      !SOLD_PLANS.includes(plan) ||
      !PAY_CURRENCIES.includes(currency) ||
      !Number.isInteger(months) ||
      months < 1 ||
      months > REFERRAL.maxRedeemMonths
    ) {
      throw new HttpException('Wrong request', 400);
    }
    const refuse = (reason: string, status = 409) =>
      new HttpException(
        { message: 'The balance cannot be exchanged', reason },
        status
      );
    // without limits a plan gives nothing, the balance would be lost
    if (!isBillingEnabled()) {
      throw refuse('billing_off');
    }

    const partner = await this.partnerOf(organizationId);
    const cost = planPrice(plan, 'MONTHLY', currency) * months;
    const before = await this._limitsService.get(organizationId);
    const expiresAt = await this._referrals.transaction(async (tx) => {
      const locked = await this._referrals.lockPartner(tx, partner.id);
      if (locked.disabledAt) {
        throw refuse('disabled');
      }
      const now = new Date();
      if (
        (await this._referrals.available(tx, partner.id, currency, now)) < cost
      ) {
        throw refuse('not_enough', 400);
      }
      const state = await this._orders.lockOrganization(
        tx,
        organizationId,
        now
      );
      const decision = redemptionEnd({ plan, months, currency }, state, now);
      if ('review' in decision) {
        throw refuse(decision.review);
      }
      const grant = await replaceAccessIn(
        tx,
        organizationId,
        planAccess(plan, decision.expiresAt, 'Referral balance'),
        userId
      );
      await this._referrals.addEntry(tx, {
        partnerId: partner.id,
        kind: 'REDEMPTION',
        currency,
        amount: -cost,
        availableAt: now,
        plan,
        months,
        accessGrantId: grant.id,
        createdById: userId,
      });
      return decision.expiresAt;
    });

    // the plan and the ledger are saved, this only turns channels on or off
    try {
      await this._accessService.applyChange(organizationId, before);
    } catch (err) {
      this._logger.error(`Could not apply the limits of ${organizationId}`);
    }
    return { plan, expiresAt };
  }

  // Superadmin

  async partners(page: number) {
    const { total, partners } = await this._referrals.partnersPage(
      page,
      PAGE_SIZE
    );
    const ids = partners.map((partner) => partner.id);
    const [entries, attributions, organizations] = await Promise.all([
      this._referrals.entries(ids),
      this._referrals.attributions(ids),
      this._referrals.organizations(partners.map((p) => p.organizationId)),
    ]);
    const now = new Date();

    return {
      total,
      pageSize: PAGE_SIZE,
      partners: partners.map((partner) => {
        const own = entries.filter((e) => e.partnerId === partner.id);
        const invited = attributions.filter((a) => a.partnerId === partner.id);
        const organization = organizations.find(
          (o) => o.id === partner.organizationId
        );
        return {
          id: partner.id,
          code: partner.code,
          organizationId: partner.organizationId,
          name: organization?.name || '',
          ownerEmail: organization?.users[0]?.user.email || '',
          createdAt: partner.createdAt,
          disabled: !!partner.disabledAt,
          registrations: invited.length,
          paying: payingOf(own, invited).size,
          sums: sumsOf(own, now),
        };
      }),
    };
  }

  async partner(id: string) {
    if (!(await this._referrals.partnerById(id))) {
      throw new HttpException('Not found', 404);
    }
    // an order that can be refunded must be on the list
    await this._rewards.sync(id);
    const entries = await this._referrals.entries([id]);
    const refunded = refundedOrders(entries);
    return {
      entries: entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        date: entry.createdAt,
        amount: entry.amount,
        currency: entry.currency,
        orderId: entry.orderId,
        rejectReason: entry.rejectReason,
        refunded: refunded.has(entry.orderId),
        plan: entry.plan,
        months: entry.months,
      })),
    };
  }

  async disable(id: string, adminId: string) {
    if (!(await this._referrals.partnerById(id))) {
      throw new HttpException('Not found', 404);
    }
    await this._referrals.disablePartner(id, adminId);
    return { id };
  }
}
