import {
  isBillingEnabled,
  isPaymentAvailable,
} from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { isRussianHost } from '@gitroom/helpers/subdomain/site';
import type { PayCurrency } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

export const PRODAMUS_PROVIDER = 'prodamus';

export type ProdamusMode = 'off' | 'admin' | 'on';

// a subdomain of a Prodamus payment page: no port, user, path or query
const PAYMENT_PAGE =
  /^https:\/\/([a-z0-9-]+\.)+(payform\.ru|prodamus\.ru|prodamus\.tech)\/?$/i;

export const validPaymentPage = (url: string) => PAYMENT_PAGE.test(url);

// null while the address or the key is missing: nothing can be bought and no
// notification is accepted
export const prodamusConfig = () => {
  const url = (process.env.PRODAMUS_URL || '').trim();
  const secretKey = process.env.PRODAMUS_SECRET_KEY;
  if (!validPaymentPage(url) || !secretKey) {
    return null;
  }
  const mode = process.env.PRODAMUS_MODE;
  return {
    url: `${url.replace(/\/$/, '')}/`,
    secretKey,
    webhookKey: process.env.PRODAMUS_WEBHOOK_SECRET_KEY || secretKey,
    sys: process.env.PRODAMUS_SYS || '',
    mode: (mode === 'admin' || mode === 'on' ? mode : 'off') as ProdamusMode,
    // the payment opens in a window over the billing page
    widget: process.env.PRODAMUS_WIDGET === 'on',
  };
};

// What the site takes: roubles only on the Russian one. Euros elsewhere, once
// Prodamus accepts them (PRODAMUS_EUR)
export const currenciesFor = (host?: string | null): PayCurrency[] =>
  !isRussianHost(host) && process.env.PRODAMUS_EUR === 'on'
    ? ['rub', 'eur']
    : ['rub'];

// Whether this user may start a payment. Not isPaymentAvailable(): that one
// means Stripe, and where Stripe sells this does not
export const canBuy = (user: { isSuperAdmin?: boolean }) => {
  const mode = prodamusConfig()?.mode;
  return (
    isBillingEnabled() &&
    !isPaymentAvailable() &&
    (mode === 'on' || (mode === 'admin' && !!user.isSuperAdmin))
  );
};
