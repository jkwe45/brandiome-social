import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { parseFormBody } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.body';
import { verify } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.signature';
import { databaseUrl } from '../access/test.billing.db';
import { paymentSetup, prodamusEnv } from './test.payment.db';

const DAY = 24 * 60 * 60 * 1000;
const user = (id: string, isSuperAdmin = false) => ({ id, isSuperAdmin });
const body = (extra: Record<string, unknown> = {}) =>
  ({
    plan: 'PRO',
    period: 'MONTHLY',
    currency: 'rub',
    language: 'ru',
    ...extra,
  } as any);
const statusOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (err) => err.getStatus?.() ?? err
  );

describe.skipIf(!databaseUrl)('payment orders (Postgres)', () => {
  let ctx: ReturnType<typeof paymentSetup>;

  beforeAll(() => {
    ctx = paymentSetup();
  });
  beforeEach(() => {
    prodamusEnv();
    ctx.mail.mockReset();
  });
  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  const newOrder = async (extra: Record<string, unknown> = {}) => {
    const org = await ctx.createOrg();
    const { id } = await ctx.checkout.create(
      org.id,
      user(org.userId),
      body(extra)
    );
    return { org, id };
  };
  const paid = (id: string, extra: Record<string, unknown> = {}) =>
    ({
      orderId: id,
      status: 'success',
      isTest: false,
      amount: 129000,
      currency: 'rub',
      providerOrderId: `p-${id}`,
      receiptUrl: null,
      ...extra,
    } as any);
  const stored = (id: string) =>
    ctx.prisma.paymentOrder.findUniqueOrThrow({ where: { id } });
  const grants = (organizationId: string) =>
    ctx.prisma.accessGrant.findMany({
      where: { organizationId, type: 'PLAN', revokedAt: null },
    });
  const assign = (
    organizationId: string,
    plan: string,
    expiresAt: Date | null
  ) =>
    ctx.prisma.accessGrant.create({
      data: {
        organizationId,
        type: 'PLAN',
        plan: plan as any,
        expiresAt,
        grantedById: 'admin',
      },
    });

  it('makes a signed form with the server price and nothing about the buyer', async () => {
    const org = await ctx.createOrg();
    const made = await ctx.checkout.create(
      org.id,
      user(org.userId),
      body({ price: 1 })
    );
    expect(made.action).toBe('https://demo.payform.ru/');
    const { signature, ...fields } = made.fields;
    expect(fields).toEqual({
      do: 'pay',
      order_id: made.id,
      'products[0][name]': 'Brandiome Social, тариф Pro, 1 месяц',
      'products[0][price]': '1290.00',
      'products[0][quantity]': '1',
      currency: 'rub',
      urlReturn: `https://app.example.test/billing?order=${made.id}`,
      urlSuccess: `https://app.example.test/billing?order=${made.id}`,
      urlNotification: 'https://app.example.test/api/payment/prodamus',
    });
    const tree = await parseFormBody(
      Buffer.from(new URLSearchParams(made.fields).toString()),
      'application/x-www-form-urlencoded'
    );
    expect(verify(tree!, 'fixture-key', signature)).toBe(true);
    expect(JSON.stringify(made)).not.toContain('@');
    expect(await stored(made.id)).toMatchObject({
      amount: 129000,
      currency: 'rub',
      status: 'PENDING',
      userId: org.userId,
      organizationId: org.id,
    });
  });

  it('sells in dollars with an English name, and sends sys when there is one', async () => {
    process.env.PRODAMUS_SYS = 'shop';
    const org = await ctx.createOrg();
    const { fields } = await ctx.checkout.create(
      org.id,
      user(org.userId),
      body({
        plan: 'STANDARD',
        period: 'YEARLY',
        currency: 'usd',
        language: 'en',
      })
    );
    expect(fields).toMatchObject({
      'products[0][name]': 'Brandiome Social, Start plan, 1 year',
      'products[0][price]': '90.00',
      currency: 'usd',
      sys: 'shop',
    });
  });

  it('sells only as the mode says', async () => {
    const org = await ctx.createOrg();
    const make = (isSuperAdmin: boolean) =>
      statusOf(
        ctx.checkout.create(org.id, user(org.userId, isSuperAdmin), body())
      );
    delete process.env.PRODAMUS_MODE;
    expect([await make(true), await make(false)]).toEqual([400, 400]);
    process.env.PRODAMUS_MODE = 'admin';
    expect([await make(true), await make(false)]).toEqual(['ok', 400]);
    process.env.PRODAMUS_MODE = 'on';
    expect(await make(false)).toBe('ok');
  });

  it('refuses what would have to wait for a person', async () => {
    const org = await ctx.createOrg();
    await assign(org.id, 'ULTIMATE', new Date(Date.now() + 10 * DAY));
    await expect(
      ctx.checkout.create(org.id, user(org.userId), body())
    ).rejects.toMatchObject({ response: { reason: 'higher_plan' } });
  });

  it('takes 20 orders a day from an organization, not a 21st', async () => {
    const org = await ctx.createOrg();
    const other = await ctx.createOrg();
    const make = (o: typeof org) =>
      statusOf(ctx.checkout.create(o.id, user(o.userId), body()));
    const results = await Promise.all(
      Array.from({ length: 21 }, () => make(org))
    );
    expect(results.filter((r) => r === 'ok')).toHaveLength(20);
    expect(results.filter((r) => r === 429)).toHaveLength(1);
    expect(await make(other)).toBe('ok');
  });

  it('shows an order only to its organization, and no unpaid ones in the history', async () => {
    const { org, id } = await newOrder();
    const other = await ctx.createOrg();
    expect((await ctx.checkout.list(org.id, id)).order).toMatchObject({
      id,
      status: 'PENDING',
    });
    expect((await ctx.checkout.list(org.id)).orders).toEqual([]);
    expect(await ctx.checkout.list(other.id, id)).toEqual({
      order: null,
      orders: [],
    });
    await ctx.settlement.apply(paid(id));
    const { orders } = await ctx.checkout.list(org.id);
    expect(orders).toHaveLength(1);
    expect(Object.keys(orders[0]).sort()).toEqual(
      [
        'amount',
        'coversUntil',
        'createdAt',
        'currency',
        'id',
        'paidAt',
        'period',
        'plan',
        'receiptUrl',
        'status',
      ].sort()
    );
  });

  it('gives the plan for a signed success', async () => {
    const { org, id } = await newOrder();
    await ctx.settlement.apply(
      paid(id, { receiptUrl: 'https://receipt.example.test/1' })
    );
    const order = await stored(id);
    const [grant] = await grants(org.id);
    expect(order).toMatchObject({
      status: 'PAID',
      providerOrderId: `p-${id}`,
      accessGrantId: grant.id,
      coversUntil: grant.expiresAt,
      receiptUrl: 'https://receipt.example.test/1',
    });
    expect(grant).toMatchObject({
      plan: 'PRO',
      grantedById: org.userId,
      note: `Prodamus, order ${id}`,
    });
    expect((await ctx.limits.get(org.id)).plan).toBe('PRO');
  });

  it('gives it once, however often and however parallel it is told', async () => {
    const { org, id } = await newOrder();
    await Promise.all([
      ctx.settlement.apply(paid(id)),
      ctx.settlement.apply(paid(id)),
      ctx.settlement.apply(paid(id)),
    ]);
    const first = await stored(id);
    await ctx.settlement.apply(paid(id));
    await ctx.settlement.apply(paid(id, { status: 'order_canceled' }));
    expect(await stored(id)).toMatchObject({
      status: 'PAID',
      coversUntil: first.coversUntil,
    });
    expect(
      await ctx.prisma.accessGrant.count({ where: { organizationId: org.id } })
    ).toBe(1);
    expect(ctx.mail).not.toHaveBeenCalled();
  });

  it('tells the admin about a second payment of a paid order', async () => {
    const { org, id } = await newOrder();
    await ctx.settlement.apply(paid(id));
    await ctx.settlement.apply(paid(id, { providerOrderId: `second-${id}` }));
    expect(await grants(org.id)).toHaveLength(1);
    expect(ctx.mail).toHaveBeenCalledTimes(1);
  });

  it('adds two different orders paid at once, one after the other', async () => {
    const { org, id } = await newOrder();
    const second = await ctx.checkout.create(org.id, user(org.userId), body());
    await Promise.all([
      ctx.settlement.apply(paid(id)),
      ctx.settlement.apply(paid(second.id)),
    ]);
    const [grant] = await grants(org.id);
    expect(grant.expiresAt!.getTime() - Date.now()).toBeGreaterThan(55 * DAY);
  });

  it('marks a cancelled order, and still takes a later success', async () => {
    const { org, id } = await newOrder();
    await ctx.settlement.apply(paid(id, { status: 'order_denied' }));
    expect((await stored(id)).status).toBe('FAILED');
    expect(await grants(org.id)).toHaveLength(0);
    await ctx.settlement.apply(paid(id));
    expect((await stored(id)).status).toBe('PAID');
  });

  it.each([
    [{ amount: 100 }, 'amount'],
    [{ amount: null }, 'amount'],
    [{ currency: 'usd' }, 'currency'],
  ])(
    'holds a payment that does not match the order %o',
    async (extra, reason) => {
      const { org, id } = await newOrder();
      await ctx.settlement.apply(paid(id, extra));
      expect(await stored(id)).toMatchObject({
        status: 'REVIEW',
        reviewReason: reason,
      });
      expect(await grants(org.id)).toHaveLength(0);
      const [to, , html] = ctx.mail.mock.calls[0] as unknown as string[];
      expect(to).toBe('admin@example.test');
      expect(html).toContain(id);
      expect(html).not.toContain(org.email);

      ctx.mail.mockClear();
      await ctx.settlement.apply(paid(id));
      expect((await stored(id)).status).toBe('REVIEW');
    }
  );

  it('writes about a held payment to the billing mailbox when one is set', async () => {
    process.env.BILLING_ADMIN_EMAIL = 'billing@example.test';
    const { id } = await newOrder();
    await ctx.settlement.apply(paid(id, { amount: 100 }));
    const [to] = ctx.mail.mock.calls[0] as unknown as string[];
    expect(to).toBe('billing@example.test');
  });

  it('holds a payment when a subscription or a deleted organization got in the way', async () => {
    const subscribed = await newOrder();
    await ctx.prisma.subscription.create({
      data: {
        organizationId: subscribed.org.id,
        subscriptionTier: 'PRO',
        period: 'MONTHLY',
        totalChannels: 15,
      },
    });
    const deleted = await newOrder();
    await ctx.prisma.organization.update({
      where: { id: deleted.org.id },
      data: { deletedAt: new Date() },
    });
    await ctx.settlement.apply(paid(subscribed.id));
    await ctx.settlement.apply(paid(deleted.id));
    expect((await stored(subscribed.id)).reviewReason).toBe('subscription');
    expect((await stored(deleted.id)).reviewReason).toBe(
      'organization_deleted'
    );
  });

  it('keeps the unused time of a lower plan', async () => {
    const { org, id } = await newOrder();
    await assign(org.id, 'STANDARD', new Date(Date.now() + 30 * DAY));
    await ctx.settlement.apply(paid(id));
    const [grant] = await grants(org.id);
    expect(grant.plan).toBe('PRO');
    const days = (grant.expiresAt!.getTime() - Date.now()) / DAY;
    // a month of Pro and 30 days of Start worth 690/1290 of it
    expect(days).toBeGreaterThan(28 + 15.9);
    expect(days).toBeLessThan(31 + 16.1);
  });

  it('logs and forgets an order it does not know', async () => {
    await expect(
      ctx.settlement.apply(paid('nothing'))
    ).resolves.toBeUndefined();
    await expect(
      ctx.settlement.apply(paid(null as any))
    ).resolves.toBeUndefined();
  });

  it('keeps the payment when applying the new limits fails', async () => {
    const { org, id } = await newOrder();
    const spy = vi
      .spyOn(ctx.access, 'applyChange')
      .mockRejectedValueOnce(new Error('down'));
    await expect(ctx.settlement.apply(paid(id))).resolves.toBeUndefined();
    expect((await stored(id)).status).toBe('PAID');
    expect(await grants(org.id)).toHaveLength(1);
    spy.mockRestore();
  });
});
