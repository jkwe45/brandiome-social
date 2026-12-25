import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PaymentService } from '@gitroom/nestjs-libraries/services/payment/payment.service';
import { PaymentProviderManager } from '@gitroom/nestjs-libraries/services/payment/payment.provider.manager';
import {
  PaymentProvider,
  PaymentProviderAbstract,
} from '@gitroom/nestjs-libraries/services/payment/payment.provider.interface';
import { ProdamusProvider } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.provider';
import { parseFormBody } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.body';
import { sign } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.signature';
import { PaymentSettlementService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.settlement.service';
import { SubscriptionService } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { rawFormBody } from '@gitroom/backend/services/payment/raw.form.body';
import { PaymentController } from './payment.controller';

@PaymentProvider({ provider: 'fixture' })
class FixtureProvider extends PaymentProviderAbstract {
  platform = 'mobile' as const;
  validateWebhook() {
    return {};
  }
  async processWebhook() {
    return { ok: true };
  }
}

const KEY = 'fixture-key';
const URLENCODED = 'application/x-www-form-urlencoded';
const fields: Record<string, string> = {
  order_num: 'order-1',
  order_id: '555',
  sum: '690.00',
  currency: 'rub',
  payment_status: 'success',
  customer_phone: '+70000000000',
  customer_email: 'buyer@example.test',
  'products[0][name]': 'Тариф / Start',
  receipt_url: 'https://receipt.example.test/1',
};

const signatureOf = async (data: Record<string, string>, key = KEY) =>
  sign(
    (await parseFormBody(
      Buffer.from(new URLSearchParams(data).toString()),
      URLENCODED
    ))!,
    key
  );

describe('Prodamus notifications over HTTP', () => {
  let app: INestApplication;
  let url: string;
  const env = { ...process.env };
  const settlement = { apply: vi.fn() };
  const logged: string[] = [];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PaymentController],
      providers: [
        PaymentService,
        PaymentProviderManager,
        ProdamusProvider,
        FixtureProvider,
        { provide: PaymentSettlementService, useValue: settlement },
        { provide: SubscriptionService, useValue: {} },
      ],
    }).compile();
    // as main.ts sets the application up
    app = module.createNestApplication({ rawBody: true, logger: false });
    app.use('/payment/prodamus', rawFormBody);
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app.close();
    process.env = env;
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    settlement.apply.mockReset().mockResolvedValue(undefined);
    logged.length = 0;
    for (const level of ['log', 'warn', 'error'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...args: any[]) => {
        logged.push(args.join(' '));
      });
    }
    process.env.PRODAMUS_URL = 'https://demo.payform.ru';
    process.env.PRODAMUS_SECRET_KEY = KEY;
    delete process.env.PRODAMUS_WEBHOOK_SECRET_KEY;
    delete process.env.PRODAMUS_MODE;
  });

  const send = (
    body: BodyInit,
    signature?: string,
    contentType: string | null = URLENCODED,
    path = 'prodamus'
  ) =>
    fetch(`${url}/payment/${path}`, {
      method: 'POST',
      body,
      headers: {
        ...(contentType ? { 'Content-Type': contentType } : {}),
        ...(signature ? { Sign: signature } : {}),
      },
    });
  const signed = async (data: Record<string, string>) =>
    send(new URLSearchParams(data).toString(), await signatureOf(data));

  it('answers exactly 200 to a signed payment, with the mode off too', async () => {
    const response = await signed(fields);
    expect(response.status).toBe(200);
    expect(settlement.apply).toHaveBeenCalledWith({
      orderId: 'order-1',
      status: 'success',
      isTest: false,
      amount: 69000,
      currency: 'rub',
      providerOrderId: '555',
      receiptUrl: 'https://receipt.example.test/1',
    });
  });

  it('accepts multipart', async () => {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => form.append(key, value));
    const response = await send(form, await signatureOf(fields), null);
    expect(response.status).toBe(200);
    expect(settlement.apply).toHaveBeenCalledTimes(1);
  });

  it('ignores signature fields in the body', async () => {
    const body = new URLSearchParams({
      ...fields,
      signature: 'a',
      sign: 'b',
      _payform_sign: 'c',
    });
    const response = await send(body.toString(), await signatureOf(fields));
    expect(response.status).toBe(200);
  });

  it('uses the notification key when there is one', async () => {
    process.env.PRODAMUS_WEBHOOK_SECRET_KEY = 'service';
    const text = new URLSearchParams(fields).toString();
    expect((await send(text, await signatureOf(fields))).status).toBe(400);
    expect(
      (await send(text, await signatureOf(fields, 'service'))).status
    ).toBe(200);
  });

  it('refuses a bad or missing signature and says which fields came, not what was in them', async () => {
    const text = new URLSearchParams(fields).toString();
    for (const signature of [undefined, 'f'.repeat(64)]) {
      expect((await send(text, signature)).status).toBe(400);
    }
    expect(settlement.apply).not.toHaveBeenCalled();
    const log = logged.join('\n');
    expect(log).toContain(URLENCODED);
    expect(log).toContain('customer_email');
    expect(log).toContain('order-1');
    for (const secret of ['buyer@', '+7000', '690.00', KEY, 'ffff']) {
      expect(log).not.toContain(secret);
    }
  });

  it('refuses what is not a form, and everything while not configured', async () => {
    expect((await send('{"a":1}', 'x', 'application/json')).status).toBe(400);
    expect((await send(`a=${'x'.repeat(200_000)}`, 'x')).status).toBe(413);
    delete process.env.PRODAMUS_SECRET_KEY;
    expect((await signed(fields)).status).toBe(400);
  });

  it('gives nothing for a test payment', async () => {
    expect((await signed({ ...fields, is_test: '1' })).status).toBe(200);
    expect(settlement.apply).not.toHaveBeenCalled();
    expect(logged.join()).toContain('order-1');
  });

  it('answers 200 to a status it does not know and changes nothing', async () => {
    const response = await signed({ ...fields, payment_status: 'refunded' });
    expect(response.status).toBe(200);
    expect(settlement.apply).not.toHaveBeenCalled();
    expect(logged.join()).toContain('order-1');
  });

  it('keeps only an https receipt, under either name', async () => {
    const { receipt_url, ...rest } = fields;
    await signed({
      ...rest,
      link_to_receipt: 'https://receipt.example.test/2',
    });
    await signed({ ...rest, receipt_url: 'javascript:alert(1)' });
    expect(settlement.apply.mock.calls.map(([e]) => e.receiptUrl)).toEqual([
      'https://receipt.example.test/2',
      null,
    ]);
  });

  it('answers 5xx when our own database fails, so it is sent again', async () => {
    settlement.apply.mockRejectedValue(new Error('database is away'));
    const response = await signed(fields);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('database');
  });

  it('leaves the status other providers get', async () => {
    const response = await send('{}', undefined, 'application/json', 'fixture');
    expect(response.status).toBe(201);
  });

  it('is never the provider new web subscriptions use', () => {
    const manager = app.get(PaymentProviderManager);
    expect(() => manager.getDefaultProvider('web')).toThrow('No payment');
  });
});
