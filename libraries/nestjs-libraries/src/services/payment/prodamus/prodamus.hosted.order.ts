import { Logger } from '@nestjs/common';
import type { buildCheckout } from './prodamus.checkout';

const TIMEOUT = 5000;
const REDIRECTS = [301, 302, 303];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WIDGET = 'https://widget.payform.ru/';

// the order in the address Prodamus redirects to, built again from its
// checked parts
const fromLocation = (location: string | null) => {
  if (!location || !URL.canParse(location)) {
    return null;
  }
  const { protocol, username, password, port, hostname, searchParams } =
    new URL(location);
  const id = searchParams.get('orderId') || '';
  const ours = hostname === 'payform.ru' || hostname.endsWith('.payform.ru');
  if (
    protocol !== 'https:' ||
    username ||
    password ||
    port ||
    !ours ||
    !UUID.test(id)
  ) {
    return null;
  }
  return {
    widgetUrl: `${WIDGET}?orderId=${id}`,
    pageUrl: `https://${hostname}/?orderId=${id}`,
  };
};

export type HostedOrder = NonNullable<ReturnType<typeof fromLocation>>;

// Sends the signed form from the server, so the browser can open the order by
// its id. Never throws: with null the buyer is sent to the page as before
export const hostedOrder = async ({
  action,
  fields,
}: ReturnType<typeof buildCheckout>): Promise<HostedOrder | null> => {
  let status: number | string = 'none';
  try {
    const response = await fetch(action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    status = response.status;
    const hosted = REDIRECTS.includes(response.status)
      ? fromLocation(response.headers.get('location'))
      : null;
    if (hosted) {
      return hosted;
    }
  } catch {
    // the error may carry the address, only the status is logged
  }
  new Logger('Prodamus').warn(`No hosted order, status ${status}`);
  return null;
};
