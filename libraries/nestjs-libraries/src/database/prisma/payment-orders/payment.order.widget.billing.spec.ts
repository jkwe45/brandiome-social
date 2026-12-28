import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prodamusEnv } from './test.payment.db';
import { PaymentOrderService } from './payment.order.service';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const order = {
  id: 'order-1',
  plan: 'PRO',
  period: 'MONTHLY',
  amount: 129000,
  currency: 'rub',
  language: 'ru',
};

// no database: only what create() does around the stored order
describe('payment order for the widget', () => {
  const env = { ...process.env };
  const request = vi.fn();
  let committed = false;
  const orders = {
    transaction: async () => {
      committed = true;
      return order;
    },
  } as any;
  const create = () =>
    new PaymentOrderService(orders).create('org', { id: 'user' }, {
      plan: 'PRO',
      period: 'MONTHLY',
      currency: 'rub',
    } as any);

  beforeEach(() => {
    prodamusEnv();
    delete process.env.PRODAMUS_WIDGET;
    committed = false;
    request.mockReset();
    vi.stubGlobal('fetch', request);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
  });

  it('asks Prodamus nothing while the widget is off', async () => {
    const made = await create();
    expect(Object.keys(made).sort()).toEqual(['action', 'fields', 'id']);
    expect(request).not.toHaveBeenCalled();
  });

  it('adds the order made by the server, after the commit', async () => {
    process.env.PRODAMUS_WIDGET = 'on';
    request.mockImplementation(async () => {
      expect(committed).toBe(true);
      return new Response(null, {
        status: 302,
        headers: { location: `https://link.payform.ru/?orderId=${ID}` },
      });
    });
    const made = await create();
    expect(made).toMatchObject({
      id: 'order-1',
      action: 'https://demo.payform.ru/',
      hosted: {
        widgetUrl: `https://widget.payform.ru/?orderId=${ID}`,
        pageUrl: `https://link.payform.ru/?orderId=${ID}`,
      },
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('still returns the form when Prodamus does not answer', async () => {
    process.env.PRODAMUS_WIDGET = 'on';
    request.mockRejectedValue(new TypeError('fetch failed'));
    const made = await create();
    expect(made).toMatchObject({ id: 'order-1', hosted: null });
    expect(made.fields.signature).toBeTruthy();
  });
});
