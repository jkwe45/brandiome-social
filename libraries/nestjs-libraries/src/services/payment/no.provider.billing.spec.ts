import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentService } from './payment.service';
import { PaymentProviderManager } from './payment.provider.manager';
import { StripeService } from '@gitroom/nestjs-libraries/services/stripe.service';
import {
  isBillingEnabled,
  isPaymentAvailable,
} from '@gitroom/nestjs-libraries/services/billing/billing.enabled';

describe('billing with no payment provider configured', () => {
  beforeEach(() => {
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    process.env.BILLING_ENABLED = 'true';
  });

  const stripe = { name: 'stripe' };
  const service = (subscription: any = null) =>
    new PaymentService(
      {
        getDefaultProvider: () => ({ provider: stripe, name: 'stripe' }),
        getProvider: () => stripe,
      } as any,
      {
        getSubscriptionByOrganizationId: async () => subscription,
      } as any
    );

  it('turns limits on by the flag or by a provider key, and only then', () => {
    expect([isBillingEnabled(), isPaymentAvailable()]).toEqual([true, false]);
    delete process.env.BILLING_ENABLED;
    expect(isBillingEnabled()).toBe(false);
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_fixture';
    expect([isBillingEnabled(), isPaymentAvailable()]).toEqual([true, true]);
  });

  it('answers billing reads and refuses anything that would take money', async () => {
    for (const provider of [
      service().getDefaultProvider('web'),
      await service().getProviderForOrganization('org', 'web'),
    ]) {
      expect(await provider.getInvoices('org')).toEqual([]);
      expect(await provider.getPackages()).toEqual([]);
      expect(await provider.cancelAllSubscriptions('org')).toBeUndefined();
      const refused = 'Payments are not available yet';
      expect(() => provider.validateWebhook({} as any)).toThrow(refused);
      await expect(provider.processWebhook({} as any)).rejects.toThrow(refused);
      await expect(
        (async () =>
          provider.subscribe('u', 'org', 'user', {} as any, false))()
      ).rejects.toThrow(refused);
      await expect(
        (async () => provider.portalLink('org'))()
      ).rejects.toThrow(refused);
    }
  });

  it('leaves the default provider alone with billing off', () => {
    delete process.env.BILLING_ENABLED;
    expect(service().getDefaultProvider('web')).toBe(stripe);
  });

  it('cancels nothing, without a crash, when an account is deleted', async () => {
    const real = new StripeService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    await expect(
      real.cancelAllSubscriptions('org')
    ).resolves.toBeUndefined();
  });
});
