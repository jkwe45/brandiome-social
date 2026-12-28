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

## Two addresses

The public site is at `/` of both addresses (`landing/`), signed in or not. The app works on both too.

- `FRONTEND_URL` is the main address. The networks' redirect URLs, e-mails, webhooks, approval, connect and invitation links, uploads, MCP and OAuth discovery use it.
- `RU_FRONTEND_URL` (optional) is the second one, Russian until a language is chosen. Unset, nothing changes. The frontend and the backend both need it. Code is in `libraries/helpers/src/subdomain/site.ts`.
- Pages of the second address call the API on their own host. The app sets cookies for the main domain; the proxy rewrites their `Domain` there. So each address has its own session, and the login page takes it from the other one: `/auth/site/start` → `issue` (there) → `finish`, with a one-time code (`site.login.controller.ts`). Only an address that answers is asked. Signing out in the menu ends both sessions.
- A Google sign-in opens the account made with a password when Google confirms the same email and accounts are confirmed by letters.
- A network returns the browser to the main address. A channel connection started on the second one is remembered by its state (`site:<state>` in Redis) and the callback page sends the browser back. A sign-in with a provider carries it in its state (`login-ru.`).
- The payment page returns the buyer to the address they started on.
- The proxy (`landing/Caddyfile`) lets the second address read `/uploads/*` from scripts, the design editor needs it.
- Tests: `pnpm test:site`.

## Plans, limits and access grants

- Limits apply when `BILLING_ENABLED=true` or a payment provider is configured (`services/billing/billing.enabled.ts`). With both off nothing is limited. No provider is connected: paid plans are shown with prices and "Payments are not available yet".
- Plans are in `subscriptions/pricing.ts`; the free plan's channels, posts, AI images, X posts and team can be changed at `/admin/access` without a deploy.
- What an organization may do is computed in one place, `access/limits.ts` + `limits.service.ts`: the highest of the free plan, its subscription, an active free grant and a paid plan assigned by hand.
- `/admin/access` (superadmin): grants, hand-assigned paid plans with an end date, single-use invite links, free plan limits. A grant is never a subscription and never touches a payment provider.
- When access ends, the newest channels above the limit are turned off (never deleted) and the owner gets one email. The hourly `accessExpiryWorkflow` handles expiry and needs `RUN_CRON`.
- Turning billing on does not turn off any channel by itself; limits apply to what is done afterwards. Give your own organization a grant first.
- Tests: `pnpm test:billing`; the database ones need `BILLING_TEST_DATABASE_URL` pointing to a throwaway database with the schema (`prisma db push`).

## Prodamus: one-time payments

A plan is bought for a month or a year. Nothing renews and nothing is charged unless the buyer pays again. Prices are on the server (`subscriptions/plan.prices.ts`), in roubles as on the landing page, with their own in euros.

Configuration (all optional):

| Variable | Meaning |
|---|---|
| `PRODAMUS_URL` | the payment page, `https://<name>.payform.ru` (or `*.prodamus.ru`, `*.prodamus.tech`), no port or path. Without a valid one the feature is off |
| `PRODAMUS_SECRET_KEY` | secret key of the page |
| `PRODAMUS_WEBHOOK_SECRET_KEY` | only if notifications are signed with another key (a `sys` service key); falls back to the one above |
| `PRODAMUS_SYS` | the integration id, if Prodamus gave one |
| `PRODAMUS_MODE` | `off` (default), `admin` (only a superadmin sees the buttons), `on` |
| `PRODAMUS_WIDGET` | `on` opens the payment in a window over the billing page; anything else (default) sends the buyer to the payment page |
| `PRODAMUS_EUR` | `on` also sells in euros on the main site. `RU_FRONTEND_URL` always sells in roubles only. Off by default: turn it on after Prodamus accepts `currency=eur` for the shop |
| `BILLING_ADMIN_EMAIL` | who is written about an order in review, a mailbox somebody reads; `EMAIL_FROM_ADDRESS` by default |

It also needs `BILLING_ENABLED=true`, `FRONTEND_URL`, `NEXT_PUBLIC_BACKEND_URL` (the notification goes to `<it>/payment/prodamus`), `EMAIL_FROM_ADDRESS` and, for the reminder, `RUN_CRON`. Stripe keys switch Prodamus buying off. The schema gets a `PaymentOrder` table and `AccessGrant.remindedAt` (`prisma db push`).

Notifications are accepted whenever the address and the key are set, in any mode: a paid order is honoured after the switch is turned off.

What a payment gives (the same rules refuse an order that would end in review):

- no paid plan: the plan from now for a month or a year;
- the same plan with an end date: the period is added to that date;
- a lower plan: the new plan from now, the unused time of the old one added by its value;
- a higher plan, a plan without an end date, an active subscription, a deleted organization, or a sum or currency that differs from the order: status `REVIEW`, the plan is not given.

The owner gets one email three days before a bought plan ends.

### The payment window

With `PRODAMUS_WIDGET=on` the server makes the Prodamus order itself: it posts the same signed form to `PRODAMUS_URL`, takes the order id from the redirect and returns it with the form. The billing page opens that order by its id in Prodamus' window (`widget.payform.ru`). Opening an order by `orderId` this way is not in Prodamus' public docs, so any failure falls back to the payment page: no order id from the server, or a window that does not load within 8 seconds. Safari (it blocks the third-party cookies the window needs), phones, tablets and narrow windows go to the page too. The window reports no success: the plan is given by the notification, as before.

To switch it off, remove `PRODAMUS_WIDGET` (or set anything but `on`) and restart the backend.

### How to test

1. `pnpm test:billing` with `BILLING_TEST_DATABASE_URL`.
2. On the server set the address and key, `PRODAMUS_MODE=admin`, buy as a superadmin.
3. `Refused a notification` in the backend log means the signature did not match: it lists the content type, field names and order number. Check the key first (`PRODAMUS_WEBHOOK_SECRET_KEY`).
4. A notification marked `is_test=1` is answered 200 and gives nothing. Demo payments signed with another key are refused.

### An order in REVIEW

The admin gets an email with the order and organization ids and the sums. Nothing is retried by itself. Check the payment in the Prodamus cabinet, then either assign the plan with its end date at `/admin/access` or refund the money in the cabinet. A second payment of an already paid order is mailed the same way and changes nothing: refund it or extend the plan by hand. The order row keeps `REVIEW` and `reviewReason` as the record.

### Refunds

Refunds are made in the Prodamus cabinet. The app is not told about them: afterwards revoke the plan at `/admin/access`.

## Connecting a payment provider later

A provider plugs in only through `services/payment` (`PaymentProviderAbstract`, registered in the provider manager). `isPaymentAvailable()` must then know its key. It must:

- verify the signature of every webhook over the raw request body;
- be idempotent by the provider's event id;
- tolerate events that arrive late or out of order (compare with the stored state, never assume a sequence);
- map provider products to our plans on the server, never trust a plan name sent by the client;
- take the organization id from data our server set when it created the checkout;
- change subscriptions through `SubscriptionService`, which keeps what grants give.

## AI

- Provider is OpenRouter. `OPENROUTER_API_KEY` and `AI_MODE` (`off` by default, `admin` for superadmins only, `on`) are needed by the backend and the frontend. `OPENAI_API_KEY` switches nothing on.
- Open: the composer assistant (`POST /ai/text`), picture generation, the inbox reply draft, "split into thread".
- The inbox reply draft offers two or three options in one call (one text of the limit), each with a translation into the interface language when it is written in another: the chosen reply (never the translation) goes into the reply box, only the user sends it.
- The left menu shows how many inbox comments wait for an answer, refreshed about once a minute (above 99: "99+").
- The inbox translates what is not in the interface language (comments, own replies, the post text) under the original, automatically when a post is opened (`POST /inbox/posts/translate`). Model `AI_TRANSLATE_MODEL` (default `anthropic/claude-haiku-5.5`). At most 40 new texts of 1000 characters in one call, 120 calls an hour per organization; the minute and money limits apply, the plan's monthly texts do not. Stored in `InboxTranslation` by the hash of the text, deleted after 29 days (`prisma db push`).
- Reply drafts (typed text, kept own texts, options) survive a reload: the browser's localStorage, per user and organization, at most 100 comments for 7 days, removed on sending and on logout.
- Every provider call goes through `AiUsageService.run` (`database/prisma/ai-usage`): mode, 20 calls a minute per user, the plan's monthly texts (`aiTexts` in `access/limits.ts`, pictures are the `ai_images` credits), then the instance limits `AI_DAILY_USD` and `AI_MONTHLY_USD`. Money is reserved before the call and settled with the cost the answer reports; when in doubt it stays counted. Plan limits apply only with billing on, the rest always.
- `AiUsage` keeps who, feature, model, tokens, cost and status, never a prompt or a text. Totals are on `/admin/access`.
- Closed because they cannot be metered (`UPSTREAM_AI_OPEN` in `libraries/helpers/src/utils/ai.closed.ts`): the agent page and `/copilot/*` (chat, agent, autosuggestions), the post generator, `POST /public/agent`, AI texts and pictures of autopost, clipping, AI video and slides, the MCP generation tools and `ask_postiz`, HeyGen. A feed post of autopost goes out with its own text.
- A new call of a model belongs in `ai/ai.service.ts`; `ai.sources.ai.spec.ts` fails when a provider appears elsewhere.
- The schema gets `AiUsage` and `AiNotice` (`prisma db push`).
- Tests: `pnpm test:ai`; the database ones need `AI_TEST_DATABASE_URL` pointing to a throwaway database with the schema.

## Client approval by link

A team member picks unpublished posts and creates a link (`/approvals` routes). The client opens `<FRONTEND_URL>/approve/<token>` without an account and approves each post or asks for changes (`/public/approvals` routes, rate limited per address). Creating links is a paid-plan feature (`approvals` in `pricing.ts`) when limits apply.

- A post in a link needs approval until the team cancels that (`DELETE /approvals/posts/:postId`). Revoking a link only closes the page.
- Nothing hooks the edit paths. An approval stores a hash of the thread (channel, settings, repeat interval, and text, delay and media of every part) and the publish time; a different hash or time reads as `OUTDATED`. Approval given after the time has passed holds for any time.
- Files the system itself converts or normalizes are recorded in `ApprovalMediaAlias` and hashed as their source.
- `postWorkflowV113` asks `holdForApproval` right before publishing (`patched('client-approval-gate')`). Without a valid approval the post becomes a draft and the team is told; if the check fails, nothing is published. A later post workflow version must keep this step.
- Creating a link restarts the waiting workflows of its scheduled posts, so none stays in a version without the gate.
- The schema gets `PostApproval`, `ApprovalLink`, `ApprovalLinkPost` and `ApprovalMediaAlias` (`prisma db push`).
- Tests: `pnpm test:approvals`; the database ones need `APPROVALS_TEST_DATABASE_URL` pointing to a throwaway database with the schema (`prisma db push`).

## PDF report

A team member makes a PDF for a client from the analytics page: all channels, one client or one channel, 7, 30 or 90 days, in Russian or English (`/reports` routes). It carries the agency's name and logo and names no software, also not in the file properties. Making reports and changing the branding are paid-plan features (`reports` in `pricing.ts`) when limits apply; only admins change the branding, and a limited member gets reports for their clients only.

- Missing is never 0. A sum over part of the channels says how many, and it is compared with the previous period only over the channels that have both values. Follower change needs two daily counts of a channel.
- The data comes from `AnalyticsService`. `report.data.ts` turns it into a plain object and `report.pdf.ts` draws it with pdfkit and the Onest and Geologica fonts, without a browser or the network.
- One failing platform stays in its row. Platforms get 30 seconds for channel figures and 45 in all for posts, so the answer arrives before the proxy gives up; what is late is shown as not loaded.
- Characters the fonts lack (emoji, other scripts) and control and direction characters are left out of the drawn text.
- The logo (PNG, JPEG or WebP by content, 2 MB) is re-encoded to PNG and kept in the database.
- The schema gets `ReportBranding` (`prisma db push`).
- Tests: `pnpm test:reports`; the database ones need `REPORTS_TEST_DATABASE_URL` pointing to a throwaway database with the schema.

## Meta callbacks

Public endpoints for the Meta app dashboards, `<app>` is `threads` or `facebook` (`facebook` covers Facebook Pages and Instagram connected through Facebook):

- Deauthorize: `<backend URL>/meta-callbacks/<app>/deauthorize`. Matching channels are marked as needing a reconnect.
- Data deletion: `<backend URL>/meta-callbacks/<app>/data-deletion`. Matching channels are deleted as from the dashboard, then their platform data is erased (the dashboard deletion does not do this):
  - removed: access and refresh tokens, synced comments, automation run history (commenter names and texts), saved plug data, the channel picture file if it is in our storage and no other channel shows it;
  - reset on the channel: name ("Deleted channel"), custom name, picture, profile, account id (random), permissions, extra settings, custom instance details;
  - cleared on its posts: published post id and link, platform error messages. The posts are marked deleted.
  - kept: an MD5 hash of the account that connected the channel (free plan check; a numeric id can be guessed from it), opt-outs from automated messages (they hold the platform account id), post text, media and settings, plugs, automations, the customer group. Earlier profile pictures of the channel that were replaced by reconnects stay in storage, nothing references them.

They verify `signed_request` with `THREADS_APP_SECRET` or `FACEBOOK_APP_SECRET`. Instagram standalone (`INSTAGRAM_APP_ID`) is not covered. Tests: `pnpm test:meta`; the database ones need `META_TEST_DATABASE_URL` pointing to a throwaway database with the schema (`prisma db push`).

## Failure alerts and channel health

A user links their own Telegram in the settings; every linked member of an organization gets its alerts, on every plan: a failed post (with a Retry button), a disconnected channel, access that ends within 7 days and cannot be renewed, and a post still queued an hour after its time. The page `/channel-health` shows the same per channel.

- `TELEGRAM_ALERTS_TOKEN` is a bot of its own. Unset, or equal to `TELEGRAM_TOKEN`, the alerts are off. It also needs an https `NEXT_PUBLIC_BACKEND_URL`: the backend sets the webhook `<it>/public/telegram-alerts/webhook` at start, with a secret derived from `JWT_SECRET`.
- Retry is offered only when nothing was published for certain (`PostFailure.outcome` is `NOT_PUBLISHED`). It keeps the publish date, so a client approval stays valid.
- `postWorkflowV113` calls `reportPostFailure` after a post is marked as failed (`patched('post-failure-alert')`). A later post workflow version must keep this. A provider that cannot tell whether it published throws `BadBody` with `unconfirmed`.
- A provider whose `refreshToken()` cannot get a new token sets `tokenCannotBeRenewed`; one that publishes several times in one call has `splitsIntoSeveralPosts`.
- The hourly warnings run inside the activity of `missingPostWorkflow` and need `RUN_CRON`.
- The schema gets `TelegramAlertLink`, `TelegramAlertCode`, `PostFailure` and `ChannelWarning` (`prisma db push`).
- Tests: `pnpm test:alerts`; the database ones need `ALERTS_TEST_DATABASE_URL` pointing to a throwaway database with the schema.

## Staff access per client

- An admin can limit a member with role USER to chosen clients (`Customer`). The member sees and changes only the channels of these clients and what belongs to them. A channel without a client is hidden, and a limited member with no clients left sees nothing. Admins and owners cannot be limited; making a member ADMIN clears the limit.
- Enforced on the server, read from the database on every request. `UserOrganization.limited`, `MemberClient` and `Media.uploadedBy` are the additions to the schema (`prisma db push`).
- Default deny: `apps/backend/src/services/auth/client-access/access.routes.ts` classifies every authenticated route. A route that is not listed answers 403 to a limited member, and `pnpm test:access` fails until it is classified, so routes from upstream updates stay closed until somebody decides.
- A new list takes the member's scope down to its query (`channelsOf`), a new route with ids names them in the table. Data that leaves without a request (mail, alerts) has to filter limited members itself.
- A limited member sees only their own uploads in the media library, gets no in-app notifications or organization mail, never sees the API key, and apps they approved are refused on the public API and MCP.
- Tests: `pnpm test:access`; the database ones need `ACCESS_TEST_DATABASE_URL` pointing to a throwaway database with the schema.

## TikTok posting screen

Follows TikTok's [Content Sharing Guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines).

- The rules are in `providers-settings/tiktok.rules.ts`, shared by the DTO and the screen. The `tiktok` screen asks `creatorInfo` (`/integrations/function`) every time it opens; publishing waits for the answer, a draft can always be saved.
- A direct post has no default privacy. A post stored without one (only possible by scheduling a stored draft before this change) is not published: it fails with a message. Scheduling a TikTok draft now runs the same validation as saving it.
- `publish.blocks.ts` is generic: a channel's settings report why it must not publish yet and what to show above the publish buttons.
- `tiktok-business` has no privacy field for videos, so a direct video post accepts only "Public to everyone", also when an already scheduled one is published: a narrower choice fails instead of going out with the account default. It has no creator info either: its options are fixed and the video length is not checked.
- The server does not know video lengths, the length is checked in the browser only.
- Tests: `pnpm test:tiktok`.

## Planned work

In order. Nothing here is built unless it says so.

1. Client approval by link: built, see "Client approval by link" above.
2. Failure alerts in Telegram and channel health: built, see "Failure alerts and channel health" above.
3. Team access per customer, enforced on the server: built, see "Staff access per client" above.
4. MAX provider: postponed until a client needs it.
5. Odnoklassniki provider: postponed together with MAX.
6. PDF report with the agency's logo: built, see "PDF report" above.
7. Bulk scheduling from CSV, with a preview of errors.
8. Comment automations by keyword: built for Threads and YouTube, see "Keyword auto-replies" below. Instagram and Facebook still need the Meta webhooks and permissions.
9. AI assistant for texts and pictures: built, see "AI" above. The other upstream AI features stay closed until they can be metered.
10. Our own referral programme: built, switched off, see "Referral programme" below. The upstream one stays hidden.
11. Hints for labelling ads.
12. More networks, switched on only by the owner's decision (`HIDDEN_PROVIDERS`).

Before `PRODAMUS_MODE=on`, check that the wallet button does not appear on the sign-in and sign-up pages: it follows `paymentsAvailable`.

## Keyword auto-replies on Threads and YouTube

Upstream's automations answer Instagram and Facebook from Meta webhooks (`AUTOMATIONS_VERIFY_TOKEN`). `POLLED_AUTOMATIONS=true` (default off) adds Threads and YouTube: a public reply only, picked for a post in the composer or for whole channels. The two switches are independent, and with only this one on no connect asks for the webhook permissions.

- Source: the inbox sync (every 15 minutes, needs `RUN_CRON`). Only comments new in a sync are matched, and the reply goes out through the inbox's `inboxReply`, taking the same claim as a manual reply. Code: `automations/polled.*`.
- Never answered: own comments and our replies, comments from before the automation was last turned on (`Automation.activatedAt`) or older than 24 hours, the first sync of a channel, answered, resolved or not repliable comments, and replies under our auto-reply or in a conversation an automation already took part in (no bot loops).
- Limits: once a day per person and automation, 5 a month per person, a daily cap per channel (`polled.automations.ts`: Threads 100, YouTube 20, the YouTube quota is shared by all customers).
- Runs a month per plan are in `pricing.ts` (Free 0, Start 200, Team 500, Pro 1000, Agency 3000), read through `LimitsService`; a free grant gets the Pro value. This also applies to Instagram and Facebook.
- Names and texts of commenters on these networks are erased from the run log after 29 days.
- Reasons and errors are stored in English and shown in Russian from `libraries/helpers/src/utils/automation.texts.ts`. Notifications use the language of whoever saved the automation last.
- The schema gets `Automation.activatedAt` and `Automation.language` (`prisma db push`).
- Tests: `pnpm test:replies`; the database ones need `REPLIES_TEST_DATABASE_URL` pointing to a throwaway database with the schema.

## Referral programme

Our own one. An organization's owner or admin gets a link `<site>/r/<code>` (settings, "Referral programme"); who registers by it within 60 days of the visit earns the partner 20 % of every paid one-time order for 12 months. The rules are constants in `libraries/helpers/src/utils/referral.ts`.

- `REFERRALS_MODE`: `off` (default), `admin` (only a superadmin sees the pages; links of those partners work), `on`. The backend, the web server and the orchestrator all need it.
- The visit is handled by the web server (`apps/frontend/src/referral.visit.ts`): an httpOnly cookie with the code only, the first partner wins. Each address has its own cookie.
- Only a new organization is attributed, never one joining a team by invitation.
- `ReferralEntry` is a ledger, balances are always its sum. A reward is pending for 14 days. A rejected one (shared member, the same email, the partner paid) is shown to the superadmin only.
- Refunds are made in the payment cabinet, then recorded at `/admin/referrals` ("Payment refunded"): the reward is cancelled, a spent one makes the balance negative.
- A balance buys whole months of a plan by the rules of a purchase and never moves the end date earlier. It needs billing to be on, is not an order and earns nobody a reward. No money is paid out. Such months get no "plan ends soon" email.
- Settlement does not wait for the reward, the hourly `accessExpiryWorkflow` makes the missing ones (`RUN_CRON`).
- A disabled partner cannot be enabled again from the app.
- The schema gets `ReferralPartner`, `ReferralAttribution` and `ReferralEntry` (`prisma db push`).
- Tests: `pnpm test:referrals`; the database ones need `REFERRALS_TEST_DATABASE_URL` pointing to a throwaway database with the schema.
