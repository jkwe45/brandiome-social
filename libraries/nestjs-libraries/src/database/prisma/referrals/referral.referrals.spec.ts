import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PaymentSettlementService } from '../payment-orders/payment.settlement.service';
import { referralSetup } from './test.referral.db';

const databaseUrl = process.env.REFERRALS_TEST_DATABASE_URL;
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!databaseUrl)('referral programme (Postgres)', () => {
  let ctx: ReturnType<typeof referralSetup>;

  beforeAll(() => {
    ctx = referralSetup();
  });
  beforeEach(() => {
    process.env.REFERRALS_MODE = 'on';
    process.env.BILLING_ENABLED = 'true';
    process.env.FRONTEND_URL = 'https://app.example.test';
    delete process.env.RU_FRONTEND_URL;
  });
  afterAll(async () => {
    delete process.env.REFERRALS_MODE;
    await ctx?.prisma.$disconnect();
  });

  type Org = Awaited<ReturnType<typeof ctx.createOrg>>;

  const partner = async () => {
    const org = await ctx.createOrg();
    const { code } = await ctx.referrals.dashboard(org.id);
    const row = await ctx.prisma.referralPartner.findUniqueOrThrow({
      where: { organizationId: org.id },
    });
    return { org, code, id: row.id };
  };
  const invite = async (code: string) => {
    const org = await ctx.createOrg();
    await ctx.referrals.attribute(org.id, code);
    return org;
  };
  const order = (org: Org, extra: Record<string, unknown> = {}) =>
    ctx.prisma.paymentOrder.create({
      data: {
        organizationId: org.id,
        userId: org.userId,
        plan: 'PRO',
        period: 'MONTHLY',
        amount: 129000,
        currency: 'rub',
        language: 'ru',
        status: 'PAID',
        paidAt: new Date(),
        ...extra,
      } as any,
    });
  const entries = (partnerId: string) =>
    ctx.prisma.referralEntry.findMany({
      where: { partnerId },
      orderBy: { createdAt: 'asc' },
    });
  const balance = async (org: Org, currency = 'rub') =>
    (await ctx.referrals.dashboard(org.id)).balances.find(
      (b) => b.currency === currency
    ) || { currency, pending: 0, available: 0 };
  const mature = (partnerId: string) =>
    ctx.prisma.referralEntry.updateMany({
      where: { partnerId },
      data: { availableAt: new Date(Date.now() - 1000) },
    });
  // a partner with `amount / 5` rubles ready to spend
  const rich = async (amount = 645000) => {
    const p = await partner();
    const buyer = await invite(p.code);
    const paid = await order(buyer, { amount });
    await ctx.rewards.rewardOrder(paid.id);
    await mature(p.id);
    return { ...p, buyer, orderId: paid.id };
  };
  const grants = (organizationId: string) =>
    ctx.prisma.accessGrant.findMany({
      where: { organizationId, type: 'PLAN', revokedAt: null },
    });
  const redeem = (org: Org, plan = 'PRO', months = 1) =>
    ctx.referrals.redeem(org.id, org.userId, {
      plan,
      months,
      currency: 'rub',
    } as any);
  const reason = (promise: Promise<unknown>) =>
    promise.then(
      () => 'ok',
      (err) => err.response?.reason ?? err.message
    );

  it('gives an organization one code and a link', async () => {
    const org = await ctx.createOrg();
    const [a, b] = await Promise.all([
      ctx.referrals.dashboard(org.id),
      ctx.referrals.dashboard(org.id),
    ]);
    expect(a.code).toBe(b.code);
    expect(a.code).toHaveLength(8);
    expect(org.id).not.toContain(a.code);
    expect(a.link).toBe(`https://app.example.test/r/${a.code}`);
  });

  it('gives the link of the address the partner is on', async () => {
    process.env.RU_FRONTEND_URL = 'https://ru.example.test';
    const org = await ctx.createOrg();
    const { link, code } = await ctx.referrals.dashboard(
      org.id,
      'ru.example.test'
    );
    expect(link).toBe(`https://ru.example.test/r/${code}`);
  });

  it('attributes once, to the first partner, for 12 months', async () => {
    const first = await partner();
    const second = await partner();
    const org = await invite(first.code);
    await ctx.referrals.attribute(org.id, second.code);
    const rows = await ctx.prisma.referralAttribution.findMany({
      where: { organizationId: org.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ partnerId: first.id, rejectReason: null });
    const months = (+rows[0].endsAt - +rows[0].registeredAt) / (30.44 * DAY);
    expect(Math.round(months)).toBe(12);
  });

  it('attributes nothing for an unknown code, or with the programme off', async () => {
    const p = await partner();
    const org = await ctx.createOrg();
    await ctx.referrals.attribute(org.id, 'zzzzzzzz');
    await ctx.referrals.attribute(org.id, undefined);
    await ctx.referrals.attribute(org.id, '../../etc');
    process.env.REFERRALS_MODE = 'off';
    await ctx.referrals.attribute(org.id, p.code);
    expect(await ctx.referrals.isKnown(p.code)).toBe(false);
    expect(
      await ctx.prisma.referralAttribution.count({
        where: { organizationId: org.id },
      })
    ).toBe(0);
  });

  it('rewards every paid order, once, pending for 14 days', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    const one = await order(buyer);
    const two = await order(buyer, { amount: 999, currency: 'eur' });
    await Promise.all([
      ctx.rewards.rewardOrder(one.id),
      ctx.rewards.rewardOrder(one.id),
      ctx.rewards.rewardOrder(two.id),
    ]);
    await ctx.rewards.sync();
    const rows = await entries(p.id);
    expect(rows.map((r) => r.amount).sort()).toEqual([199, 25800]);
    expect(+rows[0].availableAt - +one.paidAt!).toBeGreaterThan(13 * DAY);
    expect(await balance(p.org)).toMatchObject({
      pending: 25800,
      available: 0,
    });
    expect(await balance(p.org, 'eur')).toMatchObject({ pending: 199 });
    await mature(p.id);
    expect(await balance(p.org)).toMatchObject({
      pending: 0,
      available: 25800,
    });
  });

  it('gives nothing for an order that is not paid, until it is', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    const held = await order(buyer, { status: 'REVIEW' });
    const pending = await order(buyer, { status: 'PENDING', paidAt: null });
    await ctx.rewards.rewardOrder(held.id);
    await ctx.rewards.rewardOrder(pending.id);
    await ctx.rewards.sync();
    expect(await entries(p.id)).toEqual([]);
    await ctx.prisma.paymentOrder.update({
      where: { id: held.id },
      data: { status: 'PAID' },
    });
    await ctx.rewards.sync();
    expect(await entries(p.id)).toHaveLength(1);
  });

  it('stops after the 12 months', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    const late = await order(buyer, {
      paidAt: new Date(Date.now() + 367 * DAY),
    });
    const early = await order(buyer, {
      paidAt: new Date(Date.now() - DAY),
    });
    await ctx.rewards.rewardOrder(late.id);
    await ctx.rewards.rewardOrder(early.id);
    expect(await entries(p.id)).toEqual([]);
  });

  it('cancels the reward of a refunded order, once', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    const paid = await order(buyer);
    await ctx.rewards.rewardOrder(paid.id);
    await Promise.all([
      ctx.rewards.refund(paid.id, 'admin'),
      ctx.rewards.refund(paid.id, 'admin'),
    ]);
    expect(await entries(p.id)).toHaveLength(2);
    expect(await balance(p.org)).toMatchObject({ pending: 0, available: 0 });
    await ctx.rewards.sync();
    await mature(p.id);
    expect(await balance(p.org)).toMatchObject({ pending: 0, available: 0 });
  });

  it('records a refund that comes before the reward was made', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    const paid = await order(buyer);
    process.env.REFERRALS_MODE = 'off';
    await ctx.rewards.refund(paid.id, 'admin');
    process.env.REFERRALS_MODE = 'on';
    await ctx.rewards.sync();
    expect((await entries(p.id)).map((e) => e.amount)).toEqual([25800, -25800]);
  });

  it('has nothing to cancel for an order nobody earned on', async () => {
    const org = await ctx.createOrg();
    const paid = await order(org);
    await expect(ctx.rewards.refund(paid.id, 'admin')).rejects.toMatchObject({
      status: 404,
    });
    await expect(ctx.rewards.refund('nothing', 'admin')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('goes negative when a spent reward is refunded, later rewards cover it', async () => {
    const p = await rich();
    await redeem(p.org);
    expect(await balance(p.org)).toMatchObject({ available: 0 });
    await ctx.rewards.refund(p.orderId, 'admin');
    expect(await balance(p.org)).toMatchObject({ available: -129000 });
    expect(await reason(redeem(p.org))).toBe('not_enough');
    // the days already taken stay
    expect(await grants(p.org.id)).toHaveLength(1);

    const more = await order(p.buyer, { amount: 700000 });
    await ctx.rewards.rewardOrder(more.id);
    await mature(p.id);
    expect(await balance(p.org)).toMatchObject({ available: 11000 });
  });

  it('turns the balance into months of a plan', async () => {
    const p = await rich(2000000);
    await redeem(p.org, 'PRO', 2);
    const [grant] = await grants(p.org.id);
    expect(grant).toMatchObject({ plan: 'PRO', grantedById: p.org.userId });
    expect(+grant.expiresAt! - Date.now()).toBeGreaterThan(55 * DAY);
    expect((await ctx.limits.get(p.org.id)).plan).toBe('PRO');
    expect(await balance(p.org)).toMatchObject({ available: 400000 - 258000 });
    expect(
      await ctx.prisma.paymentOrder.count({
        where: { organizationId: p.org.id },
      })
    ).toBe(0);
    await redeem(p.org, 'STANDARD', 1).catch(() => {});
    expect((await grants(p.org.id))[0].plan).toBe('PRO');
  });

  it('spends a balance once however parallel the requests', async () => {
    const p = await rich(645000);
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => reason(redeem(p.org)))
    );
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);
    expect(await balance(p.org)).toMatchObject({ available: 0 });
    expect(await grants(p.org.id)).toHaveLength(1);
  });

  it('spends no pending money, and none without billing', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    await ctx.rewards.rewardOrder((await order(buyer, { amount: 9e6 })).id);
    expect(await reason(redeem(p.org))).toBe('not_enough');
    await mature(p.id);
    delete process.env.BILLING_ENABLED;
    const stripe = process.env.STRIPE_PUBLISHABLE_KEY;
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    expect(await reason(redeem(p.org))).toBe('billing_off');
    process.env.STRIPE_PUBLISHABLE_KEY = stripe || '';
  });

  it.each([
    ['ULTIMATE', new Date(Date.now() + 10 * DAY), 'higher_plan'],
    ['PRO', null, 'no_end_date'],
    ['STANDARD', new Date(Date.now() + 300 * DAY), 'would_shorten'],
  ])(
    'never shortens what there is: %s until %s',
    async (plan, expiresAt, why) => {
      const p = await rich(2000000);
      await ctx.prisma.accessGrant.create({
        data: {
          organizationId: p.org.id,
          type: 'PLAN',
          plan: plan as any,
          expiresAt,
          grantedById: 'admin',
        },
      });
      expect(await reason(redeem(p.org))).toBe(why);
      const [grant] = await grants(p.org.id);
      expect([grant.plan, grant.expiresAt]).toEqual([plan, expiresAt]);
      expect(await balance(p.org)).toMatchObject({ available: 400000 });
    }
  );

  describe('self-referral', () => {
    const rejected = async (
      make: (p: { org: Org; code: string }) => Promise<Org>,
      payer?: (p: { org: Org }) => string
    ) => {
      const p = await partner();
      const buyer = await make(p);
      const paid = await order(buyer, payer ? { userId: payer(p) } : {});
      await ctx.rewards.rewardOrder(paid.id);
      const [entry] = await entries(p.id);
      await mature(p.id);
      const dashboard = await ctx.referrals.dashboard(p.org.id);
      expect(dashboard.balances).toEqual([]);
      expect(dashboard.history).toEqual([]);
      return entry.rejectReason;
    };
    const rename = (org: Org, email: string) =>
      ctx.prisma.user.update({ where: { id: org.userId }, data: { email } });

    it('by the same email, written another way', async () => {
      const tag = Date.now();
      expect(
        await rejected(async (p) => {
          await rename(p.org, `jane.roe${tag}@gmail.com`);
          const org = await ctx.createOrg();
          await rename(org, `janeroe${tag}+2@googlemail.com`);
          await ctx.referrals.attribute(org.id, p.code);
          return org;
        })
      ).toBe('same_email');
    });

    it('by a shared member who joined later', async () => {
      expect(
        await rejected(async (p) => {
          const org = await invite(p.code);
          await ctx.prisma.userOrganization.create({
            data: { userId: p.org.userId, organizationId: org.id },
          });
          return org;
        })
      ).toBe('shared_user');
    });

    it('by the payer', async () => {
      expect(
        await rejected(
          (p) => invite(p.code),
          (p) => p.org.userId
        )
      ).toBe('payer_is_partner');
    });
  });

  it('shows the partner a date and paid or not, nothing about who', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    await invite(p.code);
    await ctx.rewards.rewardOrder((await order(buyer)).id);
    const data = await ctx.referrals.dashboard(p.org.id);
    expect(data.registrations).toBe(2);
    expect(data.paying).toBe(1);
    expect(data.invited.map((i) => Object.keys(i).sort())).toEqual([
      ['date', 'paid'],
      ['date', 'paid'],
    ]);
    const text = JSON.stringify(data);
    expect(text).not.toContain(buyer.id);
    expect(text).not.toContain(buyer.email);
  });

  it('keeps the ledger when the invited account is deleted', async () => {
    const p = await rich();
    await ctx.prisma.organization.update({
      where: { id: p.buyer.id },
      data: { deletedAt: new Date() },
    });
    expect(await balance(p.org)).toMatchObject({ available: 129000 });
  });

  it('stops everything for a disabled partner', async () => {
    const p = await rich();
    await ctx.referrals.disable(p.id, 'admin');
    expect(await ctx.referrals.isKnown(p.code)).toBe(false);
    await ctx.rewards.rewardOrder((await order(p.buyer)).id);
    expect(await entries(p.id)).toHaveLength(1);
    expect(await reason(redeem(p.org))).toBe('disabled');
    expect((await ctx.referrals.dashboard(p.org.id)).disabled).toBe(true);
  });

  it('shows the superadmin the sums and the rejected ones', async () => {
    const p = await rich();
    const own = await order(p.buyer, { userId: p.org.userId });
    await ctx.rewards.rewardOrder(own.id);
    const { partners } = await ctx.referrals.partners(0);
    expect(partners.find((x) => x.id === p.id)).toMatchObject({
      registrations: 1,
      ownerEmail: p.org.email,
      sums: [
        { currency: 'rub', pending: 0, available: 129000, rejected: 25800 },
      ],
    });
    const detail = await ctx.referrals.partner(p.id);
    expect(detail.entries.map((e) => e.rejectReason).sort()).toEqual(
      [null, 'payer_is_partner'].sort()
    );
  });

  it('is rewarded by the settlement, which never fails because of it', async () => {
    const p = await partner();
    const buyer = await invite(p.code);
    const made = await order(buyer, { status: 'PENDING', paidAt: null });
    const event = {
      orderId: made.id,
      status: 'success',
      amount: 129000,
      currency: 'rub',
      providerOrderId: `p-${made.id}`,
      receiptUrl: null,
    } as any;
    const settlement = new PaymentSettlementService(
      ctx.orders,
      ctx.limits,
      ctx.access,
      { sendEmail: vi.fn() } as any,
      ctx.rewards
    );
    await settlement.apply(event);
    await settlement.apply(event);
    await vi.waitFor(async () => expect(await entries(p.id)).toHaveLength(1));

    const broken = await order(buyer, { status: 'PENDING', paidAt: null });
    const spy = vi
      .spyOn(ctx.rewards, 'rewardOrder')
      .mockRejectedValueOnce(new Error('down'));
    await expect(
      settlement.apply({
        ...event,
        orderId: broken.id,
        providerOrderId: `p-${broken.id}`,
      })
    ).resolves.toBeUndefined();
    spy.mockRestore();
  });
});
