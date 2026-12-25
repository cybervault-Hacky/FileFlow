# FileFlow Payments — Architecture, Test Mode & Launch Runbook

FileFlow's subscription payments are implemented end-to-end (Razorpay) but
**ship disabled**: no real payments can be taken until (1) merchant
onboarding provides credentials and (2) the guardian approves launch.
Until then every surface shows a calm “not open yet / test mode” state —
never a production payment error, never a fake success.

## Plans & prices

| Plan | Price | Billing | Daily limit | Notes |
|---|---|---|---|---|
| Free (`free`) | $0 | — | 20 operations/day (UTC) | All 6 tools, files up to 50 MB (unchanged) |
| Pro Monthly (`pro_monthly`) | $8.00 | 30-day period | Unlimited | Matches the pricing page exactly |
| Pro Yearly (`pro_yearly`) | $80.00 | 365-day period | Unlimited | Two months free vs monthly |

- Prices live in one place: `lib/payments/plans.ts` (env-tunable, see below).
- The landing pricing page keeps its existing prices/design; the Pro
  yearly option is offered inside the dashboard checkout.
- File size limits on the pricing page (50 MB free / 500 MB Pro) describe
  the future hosting tier; browser tools still enforce today's 50 MB cap
  for everyone. This phase adds **operation-count usage limits**, which
  the server enforces (below).
- Team plan is unchanged (“Talk to us”) and not self-serve.

## Architecture

```
Browser ──POST /api/payments/checkout {plan}──▶ Next server (auth via Supabase cookies)
   ▲                                                  │ createRazorpayOrder (REST, Basic auth)
   │  Razorpay Checkout (checkout.js, key_id only)     ▼
   │                                            payments row: status=created (service-role write)
   └────────── handler ──POST /api/payments/verify──▶ verify HMAC(order|payment)
                                                          + fetch payment from Razorpay (server→server)
Razorpay ──POST /api/payments/webhook (HMAC over raw body)──▶ processor ──▶ payments/subscriptions/plan_entitlements
```

Rules that matter:

1. **Amounts are server-side only.** The client sends just `{plan}`; the
   server prices it from `lib/payments/plans.ts` and creates the Razorpay
   order. The verify step re-checks amount + currency against the DB row.
2. **Only two paths can activate Pro**, both server-verified:
   - `/api/payments/verify` after HMAC_SHA256(`order_id|payment_id`) and a
     server-to-server payment fetch showing `captured`;
   - `/api/payments/webhook` after HMAC over the exact raw body.
   A browser response alone can never activate anything.
3. **Idempotent processing** (`lib/payments/processor.ts`): uniqueness on
   `razorpay_payment_id`, `razorpay_order_id`, `webhook_event_id` (SQL
   unique constraints). Webhook redeliveries and verify/webhook races
   return `duplicate` and never extend a period twice. Renewals of the
   same active plan extend from the current period end.
4. **Mode is server-decided.** `test` vs `live` comes from env config
   (key prefix + `LIVE_PAYMENT_ENABLED`), never from payloads. Test-mode
   activations are stored with `mode='test'` and badged “TEST MODE” in
   the dashboard — a simulated payment is never presented as real.
5. **Failed/cancelled/refunded:** `payment.failed` records the failure
   (no entitlement change; a late failure can never downgrade a captured
   payment). Checkout dismissal shows “no payment was completed”.
   Refunds mark the payment refunded and revoke the entitlement if that
   payment sourced it. Razorpay `subscription.*` events are also handled
   (cancelled/completed/expired revoke) if auto-renewing subscriptions
   are adopted later; today each period is a one-time order whose renewal
   extends the period via the same processor.
6. **Secrets never move.** `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   and `SUPABASE_SERVICE_ROLE_KEY` are read only in server route handlers
   (`lib/payments/config.ts`, `lib/supabase/admin.ts`) from Vercel env
   vars. They are never in client bundles, never in Supabase tables, and
   never committed. `RAZORPAY_KEY_ID` is the publishable half of the
   keypair — it is returned by `/api/payments/config` for checkout.js.

## Database (`supabase/migrations/20261225000000_payments_subscriptions_usage.sql`)

Applied to the FileFlow Supabase project (`dtcmuvqhkxvubsoihike`).

| Table | Contents | Client access |
|---|---|---|
| `payments` | Razorpay ids, plan, amount(cents), currency, status, mode, failure reason | SELECT own only |
| `subscriptions` | Current period per purchase/subscription, status, mode | SELECT own only |
| `plan_entitlements` | Materialised current plan per user (source of truth for `/api/usage`) | SELECT own only |
| `usage_records` | One row per completed operation (tool + timestamp) | SELECT own only |

RLS is enabled on all four with **owner-SELECT-only** policies. There are
deliberately **no client write policies** — writes happen only through
the service-role client in server routes after verification/limit checks.
Verified after applying: RLS on, exactly 4 SELECT policies, no INSERT/
UPDATE/DELETE policies for `authenticated`.

## Usage limits (server-enforced, browser processing preserved)

- `GET /api/usage` → authoritative `{plan, dailyLimit, usedToday, remaining, exhausted, periodEnd, subscriptionMode, resetAt}` for the signed-in user.
- `POST /api/usage {toolType}` → records one completed operation; **429 `usage_limit_reached`** once the plan limit is hit (over-limit records are refused server-side).
- Tool workspaces call a pre-flight gate before processing (signed-in users) and record usage on success — guests keep working fully offline/local exactly as before. If the usage API is unreachable the gate fails **open** so a network hiccup can never break the tools; the server remains authoritative for counts and the dashboard always shows them.
- The dashboard “Your plan & usage” card shows plan, used/remaining today (UTC reset), progress bar, Pro period end, and an Upgrade button. Exhausted free users see the upgrade prompt in both the tool and the dashboard.

Honest limitation: because processing is browser-local by design, a
determined user could bypass the frontend gate. The server still refuses
to *count* beyond the limit and the dashboard/pricing surfaces enforce
the plan in the product UX. Hard server-side enforcement of file work
would require moving processing server-side (separate phase).

## Configuration modes

`lib/payments/config.ts` resolves, fail-closed:

- **live** — only when `LIVE_PAYMENT_ENABLED=true` **and** key starts
  `rzp_live_` **and** key id/secret, webhook secret, `NEXT_PUBLIC_APP_URL`
  and `SUPABASE_SERVICE_ROLE_KEY` are all present.
- **test** — all credentials present with an `rzp_test_` key (the live
  flag is irrelevant; test keys can never go live).
- **disabled** — anything else. Payment endpoints answer
  `503 payments_not_configured`; the UI shows “launching soon”. This is
  the default and the current production state trajectory.

### Environment variables (Vercel → Settings → Environment Variables)

| Variable | Where | Purpose |
|---|---|---|
| `RAZORPAY_KEY_ID` | server (+ returned to browser for checkout.js) | Razorpay API key id (`rzp_test_…` / `rzp_live_…`) |
| `RAZORPAY_KEY_SECRET` | server only | Order/payment API auth + checkout HMAC |
| `RAZORPAY_WEBHOOK_SECRET` | server only | Webhook HMAC verification |
| `NEXT_PUBLIC_APP_URL` | public | Canonical base URL of the deployment |
| `LIVE_PAYMENT_ENABLED` | server only | Must stay `false` until guardian approval |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | Privileged writes after verification (Project Settings → API) |
| `PAYMENT_AMOUNT_PRO_MONTHLY_CENTS` | optional override | Default `800` |
| `PAYMENT_AMOUNT_PRO_YEARLY_CENTS` | optional override | Default `8000` — confirm with guardian before launch |
| `PAYMENT_CURRENCY` | optional override | Default `USD` |
| `USAGE_FREE_DAILY_LIMIT` | optional override | Default `20` |

Placeholders (no real values) are in `.env.example`. Never commit a filled
`.env.local`; production values belong in Vercel env vars only.

## Test mode — complete demo without real money

1. **Unit suite:** `npm run test:payments` — 21 checks: mode resolution
   (live-safety), checkout/webhook signature verification, catalogue,
   entitlement/expiry rules, processor activation, duplicate-delivery
   protection, amount-mismatch refusal, renewal extension, failed-payment
   handling, refund revocation, webhook dispatch, Razorpay client.
2. **Live test-mode wiring (needs test keys in env):** set a
   `rzp_test_…` keypair + webhook secret + service-role key locally
   (`NEXT_PUBLIC_SUPABASE_URL` to your project or a stub), run
   `npm run dev`, sign in, open Upgrade → “Test mode” banner → Razorpay
   test checkout (test card `4111 1111 1111 1111`, any future expiry/CVV)
   → Pro activates badged TEST MODE; period end shown in the dashboard.
3. **Signed webhook simulation (no Razorpay account needed):** with the
   webhook secret set in the server env, send a correctly-signed event:

   ```bash
   BODY='{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_SIM1","order_id":"order_SIM1","amount":800,"currency":"USD","status":"captured","method":"card","notes":{"user_id":"<USER_UUID>","plan":"pro_monthly"}}}}}'
   SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$RAZORPAY_WEBHOOK_SECRET" | awk '{print $NF}')
   curl -X POST http://localhost:3000/api/payments/webhook \
     -H 'Content-Type: application/json' -H "x-razorpay-signature: $SIG" -d "$BODY"
   # → {"received":true,"outcome":"activated"}  (send again → "duplicate")
   ```

   Failed-payment simulation: same shape with `"event":"payment.failed"`
   and `"status":"failed"` + `error_description` → recorded, no activation.
   Tamper with the body after signing → `400 invalid_signature`.
   Note `<USER_UUID>` must be a real `auth.users` id (mode comes from
   server config, so this activates a clearly-labelled *test* (or, if
   live were ever enabled, live) entitlement — never both).

## Launch runbook (when the guardian approves)

1. **Razorpay merchant onboarding** (guardian): activate the Razorpay
   account, complete KYC, enable the needed payment methods; note that
   USD/international pricing may need international-payments activation —
   or switch `PAYMENT_CURRENCY`/amounts to INR pricing if the guardian
   prefers domestic pricing. Confirm the yearly price ($80 default).
2. **Razorpay Dashboard → Settings → API Keys:** generate the **live**
   keypair (`rzp_live_…`). Keep test keys for staging.
3. **Razorpay Dashboard → Settings → Webhooks:** add
   `https://YOUR_DOMAIN/api/payments/webhook` with a strong webhook
   secret; subscribe to `payment.captured`, `payment.failed`,
   `order.paid`, `refund.created`, `refund.processed`
   (plus `subscription.*` only if auto-renew subscriptions are adopted).
4. **Supabase Dashboard → Project Settings → API:** copy the
   `service_role` key (server-only secret).
5. **Vercel → Settings → Environment Variables** (Production scope):
   `RAZORPAY_KEY_ID` (live), `RAZORPAY_KEY_SECRET`,
   `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL=https://YOUR_DOMAIN`,
   `SUPABASE_SERVICE_ROLE_KEY`, and only then
   `LIVE_PAYMENT_ENABLED=true`. (Preview can mirror test keys.)
6. **Redeploy**, then smoke-test: test-mode is unreachable with live keys
   by design, so verify the webhook with Razorpay’s “send test webhook”
   (it must return 200 `{received:true}`), run a small real purchase on
   the guardian’s card + refund it, and confirm rows in
   `payments`/`plan_entitlements` and the dashboard badge flip
   Free → Pro (live, no TEST chip).
7. Rollback = set `LIVE_PAYMENT_ENABLED=false` (redeploy not required for
   env change on Vercel? env changes need a new deployment) — payments
   return to the disabled state; existing entitlements still expire
   naturally by period end.

## Existing-test safety

`npm run test:supabase` (22), `npm run test:image` (9), `npm run
test:pdf` (18), `npm run test:payments` (21), `tsc --noEmit`, and
`next build` must all pass before any deploy. Pricing page prices/design,
auth, profile, notifications, animations and both engines are untouched
except additive wiring (Pro button opens checkout for signed-in users;
tools gain a usage gate/recorder that fails open).
