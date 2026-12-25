import { describe, expect, it } from 'vitest';
import { parseFormBody } from './prodamus.body';
import { canonicalJson, sign, verify } from './prodamus.signature';

const KEY = 'test_secret_key';

const samples: Record<string, Record<string, unknown>> = {
  flat: { order_id: '1', sum: '690.00', payment_status: 'success' },
  nested: {
    sum: '10.00',
    products: [
      { name: 'b', price: '10.00', quantity: '1' },
      { quantity: '2', name: 'a', price: '0' },
    ],
    subscription: { id: '5', profile_id: '9' },
  },
  unicode: { name: 'Тариф «Start» – 1 месяц ₽ 🙂', quote: 'a"b\\c\n\t' },
  slashes: { urlNotification: 'https://example.test/api/payment/prodamus?a=1' },
  empty: { customer_extra: '', commission: '0' },
  mixedKeys: { b: '1', A: '2', _a: '3', a10: '4', a9: '5' },
};

// made with the signature library Prodamus publishes (its Node version), with
// KEY, for the samples above
const OFFICIAL: Record<string, string> = {
  flat: '66996f9c3831282ac5e2e924140578c15d43d736224205c3f336c9eb88888eee',
  nested: 'e9a805b7f4ca96b58b1e118a7d0fb7d16b1fe2f421a533ee1b0969c2defe2f8f',
  unicode: 'bb15416952ad1030d0d3be016d34d0cc2ecfe493cdfeadac2ea156714d8bda5c',
  slashes: 'e4e960735de3ab93ec66b2797654e7ecdaaab955f19708638b5523fb7baa18a3',
  empty: '78442ee55118fb692f633a5be9ff6803fcce15313214c0c488e111ab05c14fcf',
  mixedKeys: '671c527904e4e9ca2d0fb21997edb3e9a06edebb82fbab280e3bcf8634692b4e',
};

describe('Prodamus signature', () => {
  it.each(Object.entries(samples))(
    'is what the official library makes: %s',
    (name, data) => {
      expect(sign(data, KEY)).toBe(OFFICIAL[name]);
    }
  );

  it('passes the two published test vectors', () => {
    const flat = {
      order_id: '12345',
      sum: '1000.00',
      customer_email: 'client@example.com',
      payment_status: 'success',
    };
    const nested = {
      order_id: 'order-77',
      sum: '2500.50',
      products: [
        {
          name: 'Тестовый курс «Запуск»',
          price: '2500.50',
          quantity: '1',
        },
      ],
      urlNotification: 'https://example.com/webhook/prodamus',
    };
    expect(sign(flat, KEY)).toBe(
      'a0c2f61457c981288d7687765a069d5e8db5b6998706115fb0c0de0988620609'
    );
    expect(sign(nested, KEY)).toBe(
      'ca54bade5070ec36f00dd966aea69bd84f5bdc89632b8f3d25c93f57340628c5'
    );
  });

  it('accepts an uppercase signature and ignores signature fields', () => {
    const data = { order_num: 'a', sum: '1.00' };
    const good = sign(data, KEY);
    expect(verify(data, KEY, good.toUpperCase())).toBe(true);
    expect(
      verify(
        { ...data, signature: 'x', sign: 'y', _payform_sign: 'z' },
        KEY,
        good
      )
    ).toBe(true);
  });

  it('refuses tampered data, another key, a missing or short signature', () => {
    const data = { order_num: 'a', sum: '1.00' };
    const good = sign(data, KEY);
    expect(verify({ ...data, sum: '2.00' }, KEY, good)).toBe(false);
    expect(verify({ ...data, extra: '' }, KEY, good)).toBe(false);
    expect(verify(data, 'other', good)).toBe(false);
    expect(verify(data, KEY, undefined)).toBe(false);
    expect(verify(data, KEY, '')).toBe(false);
    expect(verify(data, KEY, good.slice(2))).toBe(false);
  });

  it('signs a parsed form as the official parser and library do', async () => {
    const flat = {
      order_num: 'o-1',
      'products[0][name]': 'Тариф / Start',
      'products[0][price]': '690.00',
      'products[1][name]': 'b',
      'subscription[id]': '3',
    };
    const body = Buffer.from(new URLSearchParams(flat).toString());
    const parsed = await parseFormBody(
      body,
      'application/x-www-form-urlencoded'
    );
    // the official parser and library on the same fields
    expect(sign(parsed!, KEY)).toBe(
      '694695ad7869fa5a8181457492cda73aac5a28beb661ce5106ee589479780a85'
    );
  });

  // as PHP does: keys that are not 0..n-1 make an object, not a list
  it('writes a sparse index as an object key', async () => {
    const parsed = await parseFormBody(
      Buffer.from('p[999999999]=1&p[2]=b&p[10]=c'),
      'application/x-www-form-urlencoded'
    );
    expect(parsed).toBeNull();
    expect(
      canonicalJson({
        p: new Map([
          ['10', 'c'],
          ['2', 'b'],
        ]),
      })
    ).toBe('{"p":{"2":"b","10":"c"}}');
  });
});
