// Turns a notification into what the orders understand, after its signature
// was checked over the fields as they came
import { HttpException, Logger } from '@nestjs/common';
import { FormTree, parseFormBody } from './prodamus.body';
import { prodamusConfig } from './prodamus.config';
import { verify } from './prodamus.signature';

export interface PaymentEvent {
  // our order, order_num on the Prodamus side
  orderId: string | null;
  status: string;
  isTest: boolean;
  // minor units, null when unreadable
  amount: number | null;
  currency: string;
  providerOrderId: string | null;
  receiptUrl: string | null;
}

type Headers = Record<string, string | string[] | undefined>;

const ID = /^[\w-]{1,64}$/;
const SUM = /^(\d{1,9})(?:\.(\d{1,2}))?$/;
const MAX_URL_LENGTH = 500;

const header = (headers: Headers, name: string) => {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
};

const text = (body: FormTree, name: string) => {
  const value = body.get(name);
  return typeof value === 'string' ? value : '';
};

const orderId = (body: FormTree) => {
  const value = text(body, 'order_num');
  return ID.test(value) ? value : null;
};

const amount = (value: string) => {
  const match = SUM.exec(value);
  return match
    ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'))
    : null;
};

const receipt = (value: string) =>
  value.length <= MAX_URL_LENGTH &&
  URL.canParse(value) &&
  new URL(value).protocol === 'https:'
    ? new URL(value).href
    : null;

// content type, field names and our order number, never a value of the buyer
const refused = (contentType: string, body: FormTree | null) => {
  const clean = (value: string) =>
    value.replace(/[^\w.;=/ -]/g, '?').slice(0, 80);
  new Logger('Prodamus').warn(
    `Refused a notification. Type: ${clean(contentType)}. Fields: ${
      body ? [...body.keys()].slice(0, 40).map(clean).join(', ') : 'unreadable'
    }. order_num: ${(body && orderId(body)) || 'none'}`
  );
  return new HttpException('Bad notification', 400);
};

export const readNotification = async (
  rawBody: Buffer | undefined,
  headers: Headers
): Promise<PaymentEvent> => {
  const contentType = header(headers, 'content-type') || '';
  const config = prodamusConfig();
  const body = await parseFormBody(rawBody, contentType);
  if (
    !config ||
    !body ||
    !verify(body, config.webhookKey, header(headers, 'sign'))
  ) {
    throw refused(contentType, body);
  }

  const providerOrderId = text(body, 'order_id');
  return {
    orderId: orderId(body),
    status: text(body, 'payment_status'),
    isTest: text(body, 'is_test') === '1',
    amount: amount(text(body, 'sum')),
    currency: text(body, 'currency').toLowerCase(),
    providerOrderId: ID.test(providerOrderId) ? providerOrderId : null,
    receiptUrl: receipt(
      text(body, 'receipt_url') || text(body, 'link_to_receipt')
    ),
  };
};
