import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import type { prodamusConfig } from './prodamus.config';
import { toTree } from './prodamus.body';
import { sign } from './prodamus.signature';

interface CheckoutOrder {
  id: string;
  plan: string;
  period: string;
  amount: number;
  currency: string;
  language: string;
}

const productName = ({ plan, period, language }: CheckoutOrder) => {
  const { name } = pricing[plan];
  const yearly = period === 'YEARLY';
  return language === 'ru'
    ? `${BRAND_NAME}, тариф ${name}, ${yearly ? '1 год' : '1 месяц'}`
    : `${BRAND_NAME}, ${name} plan, ${yearly ? '1 year' : '1 month'}`;
};

// The signed form the browser posts to the payment page. Nothing about the
// buyer goes with it
export const buildCheckout = (
  config: NonNullable<ReturnType<typeof prodamusConfig>>,
  order: CheckoutOrder,
  // the address the buyer is on, one of ours
  site = process.env.FRONTEND_URL
) => {
  const back = `${site}/billing?order=${order.id}`;
  const backend = (process.env.NEXT_PUBLIC_BACKEND_URL || '').replace(
    /\/+$/,
    ''
  );
  const fields: Record<string, string> = {
    do: 'pay',
    order_id: order.id,
    'products[0][name]': productName(order),
    'products[0][price]': (order.amount / 100).toFixed(2),
    'products[0][quantity]': '1',
    currency: order.currency,
    urlReturn: back,
    urlSuccess: back,
    urlNotification: `${backend}/payment/prodamus`,
    ...(config.sys ? { sys: config.sys } : {}),
  };
  return {
    action: config.url,
    fields: {
      ...fields,
      signature: sign(toTree(Object.entries(fields))!, config.secretKey),
    },
  };
};
