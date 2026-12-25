import { describe, expect, it } from 'vitest';
import { parseFormBody } from './prodamus.body';

const URLENCODED = 'application/x-www-form-urlencoded; charset=utf-8';
const parse = (text: string) => parseFormBody(Buffer.from(text), URLENCODED);

const multipart = async (form: FormData) => {
  const request = new Response(form);
  return parseFormBody(
    Buffer.from(await request.arrayBuffer()),
    request.headers.get('content-type')!
  );
};

describe('Prodamus webhook body', () => {
  it('reads urlencoded fields with brackets', async () => {
    const body = await parse(
      'order_num=abc&sum=690.00&products%5B0%5D%5Bname%5D=a+b&list[]=1&list[]=2'
    );
    expect(body!.get('order_num')).toBe('abc');
    const products = body!.get('products') as Map<string, any>;
    expect(products.get('0').get('name')).toBe('a b');
    expect([...(body!.get('list') as Map<string, string>).keys()]).toEqual([
      '0',
      '1',
    ]);
  });

  it('reads multipart fields the same way', async () => {
    const form = new FormData();
    form.append('order_num', 'abc');
    form.append('products[0][name]', 'Тариф');
    const body = await multipart(form);
    expect(body!.get('order_num')).toBe('abc');
    expect((body!.get('products') as any).get('0').get('name')).toBe('Тариф');
  });

  it('refuses files', async () => {
    const form = new FormData();
    form.append('order_num', 'abc');
    form.append('upload', new Blob(['x']), 'x.txt');
    expect(await multipart(form)).toBeNull();
  });

  it.each([
    'products[999999999]=1',
    '__proto__[polluted]=1',
    'a[__proto__][polluted]=1',
    'a[constructor][prototype][polluted]=1',
    'a[b][c][d][e][f][g]=1',
    `${'k'.repeat(300)}=1`,
    Array.from({ length: 600 }, (_, i) => `f${i}=1`).join('&'),
  ])('refuses a hostile body %#', async (text) => {
    expect(await parse(text)).toBeNull();
    expect(({} as any).polluted).toBeUndefined();
  });

  it('refuses an oversized body and other content types', async () => {
    expect(await parse(`a=${'x'.repeat(200_000)}`)).toBeNull();
    expect(
      await parseFormBody(Buffer.from('{"a":1}'), 'application/json')
    ).toBeNull();
    expect(
      await parseFormBody(Buffer.from('broken'), 'multipart/form-data')
    ).toBeNull();
    expect(await parseFormBody(undefined, URLENCODED)).toBeNull();
  });
});
