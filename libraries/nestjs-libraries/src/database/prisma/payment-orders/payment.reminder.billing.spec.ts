import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseUrl } from '../access/test.billing.db';
import { paymentSetup, prodamusEnv } from './test.payment.db';

const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!databaseUrl)('reminder before a plan ends (Postgres)', () => {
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

  const newOrder = async (language = 'ru') => {
    const org = await ctx.createOrg();
    const { id } = await ctx.checkout.create(org.id, { id: org.userId }, {
      plan: 'PRO',
      period: 'MONTHLY',
      currency: 'rub',
      language,
    } as any);
    return { org, id };
  };
  const paid = (id: string) =>
    ({
      orderId: id,
      status: 'success',
      isTest: false,
      amount: 129000,
      currency: 'rub',
      providerOrderId: `p-${id}`,
      receiptUrl: null,
    } as any);
  const grants = (organizationId: string) =>
    ctx.prisma.accessGrant.findMany({
      where: { organizationId, type: 'PLAN', revokedAt: null },
    });

  const ending = async (language: 'ru' | 'en' = 'ru') => {
    const { org, id } = await newOrder(language);
    await ctx.settlement.apply(paid(id));
    const at = new Date(Date.now() + 2 * DAY);
    const [grant] = await grants(org.id);
    await ctx.prisma.accessGrant.update({
      where: { id: grant.id },
      data: { expiresAt: at },
    });
    await ctx.prisma.paymentOrder.update({
      where: { id },
      data: { coversUntil: at },
    });
    return { org, id, grant };
  };
  const mailTo = (email: string) =>
    ctx.mail.mock.calls.filter((call: any[]) => call[0] === email);

  it('writes the owner once, in the language of the order', async () => {
    const ru = await ending('ru');
    const en = await ending('en');
    await Promise.all([
      ctx.reminders.remindEnding(),
      ctx.reminders.remindEnding(),
    ]);
    await ctx.reminders.remindEnding();
    expect(mailTo(ru.org.email)).toHaveLength(1);
    expect(mailTo(en.org.email)).toHaveLength(1);
    expect((mailTo(ru.org.email)[0] as any)[2]).toContain('не продлевается');
    expect((mailTo(en.org.email)[0] as any)[2]).toContain(
      'does not renew by itself'
    );
    expect((mailTo(en.org.email)[0] as any)[2]).toContain(
      'https://app.example.test/billing'
    );
  });

  it('tries again when sending failed', async () => {
    const { org } = await ending();
    ctx.mail.mockRejectedValue(new Error('down'));
    await ctx.reminders.remindEnding();
    ctx.mail.mockReset();
    await ctx.reminders.remindEnding();
    expect(mailTo(org.email)).toHaveLength(1);
  });

  it('says nothing when something else covers the time after', async () => {
    const { org } = await ending();
    await ctx.prisma.accessGrant.create({
      data: { organizationId: org.id, type: 'GRANT', grantedById: 'admin' },
    });
    await ctx.reminders.remindEnding();
    expect(mailTo(org.email)).toHaveLength(0);
  });

  it('says nothing about a plan further away or one assigned by hand', async () => {
    const { org, id } = await newOrder();
    await ctx.settlement.apply(paid(id));
    const hand = await ctx.createOrg();
    await ctx.prisma.accessGrant.create({
      data: {
        organizationId: hand.id,
        type: 'PLAN',
        plan: 'PRO',
        expiresAt: new Date(Date.now() + DAY),
        grantedById: 'admin',
      },
    });
    await ctx.reminders.remindEnding();
    expect(mailTo(org.email)).toHaveLength(0);
    expect(mailTo(hand.email)).toHaveLength(0);
  });
});
