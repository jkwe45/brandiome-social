# Brandiome Social

A modified version of [Postiz](https://github.com/gitroomhq/postiz-app), based on v2.31.0 and
licensed under the same [AGPL-3.0](LICENSE). It is not affiliated with or endorsed by Postiz.

- `main` mirrors upstream and gets no changes of its own.
- `brandiome` holds our changes on top of an upstream release tag.
- `.github/workflows/brandiome-image.yml` builds, starts, checks and publishes the image.

To update, merge the new upstream release tag into `brandiome`:

```bash
git fetch upstream refs/tags/vX.Y.Z:refs/tags/vX.Y.Z
git merge vX.Y.Z
```

Keep our features in files of their own, and edits to upstream files small.
Do not push upstream tags to this repository: they start upstream's release workflows.

## Brand

- Name and links: `libraries/helpers/src/utils/brand.ts`.
- After merging an upstream release, run `python3 brandiome/brand-strings.py` (translations)
  and `python3 brandiome/recolor.py` (palette), then read the diff. New English strings in code
  are not rewritten by a script: search for `Postiz`.
- `node brandiome/make-logos.mjs` writes the logo files in `apps/frontend/public`.

## Plans, limits and access grants

- Limits apply when `BILLING_ENABLED=true` or a payment provider is configured (`services/billing/billing.enabled.ts`). With both off nothing is limited. No provider is connected: paid plans are shown with prices and "Payments are not available yet".
- Plans are in `subscriptions/pricing.ts`; the free plan's channels, posts, AI images, X posts and team can be changed at `/admin/access` without a deploy.
- What an organization may do is computed in one place, `access/limits.ts` + `limits.service.ts`: the highest of the free plan, its subscription, an active free grant and a paid plan assigned by hand.
- `/admin/access` (superadmin): grants, hand-assigned paid plans with an end date, single-use invite links, free plan limits. A grant is never a subscription and never touches a payment provider.
- When access ends, the newest channels above the limit are turned off (never deleted) and the owner gets one email. The hourly `accessExpiryWorkflow` handles expiry and needs `RUN_CRON`.
- Turning billing on does not turn off any channel by itself; limits apply to what is done afterwards. Give your own organization a grant first.
- Tests: `pnpm test:billing`; the database ones need `BILLING_TEST_DATABASE_URL` pointing to a throwaway database with the schema (`prisma db push`).

## Connecting a payment provider later

A provider plugs in only through `services/payment` (`PaymentProviderAbstract`, registered in the provider manager). `isPaymentAvailable()` must then know its key. It must:

- verify the signature of every webhook over the raw request body;
- be idempotent by the provider's event id;
- tolerate events that arrive late or out of order (compare with the stored state, never assume a sequence);
- map provider products to our plans on the server, never trust a plan name sent by the client;
- take the organization id from data our server set when it created the checkout;
- change subscriptions through `SubscriptionService`, which keeps what grants give.

## Meta callbacks

Public endpoints for the Meta app dashboards, `<app>` is `threads` or `facebook` (`facebook` covers Facebook Pages and Instagram connected through Facebook):

- Deauthorize: `<backend URL>/meta-callbacks/<app>/deauthorize`. Matching channels are marked as needing a reconnect.
- Data deletion: `<backend URL>/meta-callbacks/<app>/data-deletion`. Matching channels are deleted as from the dashboard, then their platform data is erased (the dashboard deletion does not do this):
  - removed: access and refresh tokens, synced comments, automation run history (commenter names and texts), saved plug data, the channel picture file if it is in our storage and no other channel shows it;
  - reset on the channel: name ("Deleted channel"), custom name, picture, profile, account id (random), permissions, extra settings, custom instance details;
  - cleared on its posts: published post id and link, platform error messages. The posts are marked deleted.
  - kept: an MD5 hash of the account that connected the channel (free plan check; a numeric id can be guessed from it), opt-outs from automated messages (they hold the platform account id), post text, media and settings, plugs, automations, the customer group. Earlier profile pictures of the channel that were replaced by reconnects stay in storage, nothing references them.

They verify `signed_request` with `THREADS_APP_SECRET` or `FACEBOOK_APP_SECRET`. Instagram standalone (`INSTAGRAM_APP_ID`) is not covered. Tests: `pnpm test:meta`; the database ones need `META_TEST_DATABASE_URL` pointing to a throwaway database with the schema (`prisma db push`).
