import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hostedOrder } from './prodamus.hosted.order';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const checkout = {
  action: 'https://demo.payform.ru/',
  fields: { do: 'pay', order_id: 'order-1', signature: 'secret-signature' },
};
const answer = (status: number, location?: string) =>
  new Response(null, {
    status,
    headers: location ? { location } : undefined,
  });

describe('Prodamus hosted order', () => {
  const request = vi.fn();
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    request.mockReset();
    vi.stubGlobal('fetch', request);
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts the signed form and follows no redirect', async () => {
    request.mockResolvedValue(
      answer(302, `https://link.payform.ru/?orderId=${ID}`)
    );
    expect(await hostedOrder(checkout)).toEqual({
      widgetUrl: `https://widget.payform.ru/?orderId=${ID}`,
      pageUrl: `https://link.payform.ru/?orderId=${ID}`,
    });
    const [url, init] = request.mock.calls[0];
    expect(url).toBe(checkout.action);
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect(init.body).toBe(new URLSearchParams(checkout.fields).toString());
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([301, 303])('accepts a %s to payform.ru itself', async (status) => {
    request.mockResolvedValue(
      answer(status, `https://payform.ru/pay?orderId=${ID}&utm=1`)
    );
    expect((await hostedOrder(checkout))!.pageUrl).toBe(
      `https://payform.ru/?orderId=${ID}`
    );
  });

  it.each([
    `https://evil.com/?orderId=${ID}`,
    `http://link.payform.ru/?orderId=${ID}`,
    `https://payform.ru.evil.com/?orderId=${ID}`,
    `https://evilpayform.ru/?orderId=${ID}`,
    `https://user@link.payform.ru/?orderId=${ID}`,
    `https://:pass@link.payform.ru/?orderId=${ID}`,
    `https://link.payform.ru:8443/?orderId=${ID}`,
    `/?orderId=${ID}`,
    'https://link.payform.ru/?orderId=123',
    `https://link.payform.ru/?orderId=${ID}x`,
    'https://link.payform.ru/',
    'not a url',
    undefined,
  ])('refuses a redirect to %s', async (location) => {
    request.mockResolvedValue(answer(302, location));
    expect(await hostedOrder(checkout)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([200, 307, 500])('gives up on status %s', async (status) => {
    request.mockResolvedValue(
      answer(status, `https://link.payform.ru/?orderId=${ID}`)
    );
    expect(await hostedOrder(checkout)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${status}`));
  });

  it.each([
    new DOMException('timed out secret-signature', 'TimeoutError'),
    new TypeError('fetch failed https://demo.payform.ru/'),
  ])('never throws and logs nothing sensitive: %s', async (error) => {
    request.mockRejectedValue(error);
    expect(await hostedOrder(checkout)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(
      /signature|payform|order-1|https/
    );
  });
});
