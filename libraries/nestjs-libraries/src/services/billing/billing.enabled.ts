// Whether a web payment provider can take money. A future provider is added to
// this check (see BRANDIOME.md, "Adding a payment provider").
export const isPaymentAvailable = () => !!process.env.STRIPE_PUBLISHABLE_KEY;

// Whether plan limits apply. They can apply without any payment provider:
// free plan, grants and hand-assigned plans work, checkout is unavailable.
export const isBillingEnabled = () =>
  process.env.BILLING_ENABLED === 'true' || isPaymentAvailable();
