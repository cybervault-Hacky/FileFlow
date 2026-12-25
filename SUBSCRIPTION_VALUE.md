# FileFlow subscription value — existing vs proposed

Written from an inspection of the real plans, entitlements and limits in
this codebase (`lib/payments/plans.ts`, `lib/membership/tiers.ts`,
`lib/membership/avatars.ts`, `lib/social/chat.ts`). **Nothing below
changes prices, billing or entitlements.** Proposals are marked as such
and are NOT active until explicitly approved.

Real payments remain disabled (`LIVE_PAYMENT_ENABLED=false`, no Razorpay
credentials configured) — no benefit below depends on a live charge.

## Existing today (activated)

### Free ("Starter", $0)
- 20 daily credits (UTC reset, no rollover) + non-expiring referral
  bonus credits (+40 per completed referral). Workload-priced operations
  with exact-cost confirmation (see `CREDITS.md`).
- Browser-local image/PDF tools, friend requests, private 1:1 chat and
  file sharing (uniform limits: 25 MB per file, 200 MB active quota —
  env-configurable via `SHARE_MAX_FILE_BYTES` / `SHARE_QUOTA_BYTES`).
- 6 basic avatars (polished gradients, no premium animation).

### Pro ($8/mo or $80/yr — configured prices, unchanged)
- **Unlimited processing**: paid members are never charged credits
  (existing entitlement, preserved). This is the headline value.
- Animated membership identity (flowing blue/violet/sky ring, aura,
  sparkles, badge) from server-verified entitlements.
- Pro avatar collection (Aurora, Orbit, Prism, Eclipse) unlocks with the
  tier; Team avatars stay locked.
- All Free social features (friends, chat, sharing) at the same limits.

### Team ($24/seat/mo on the pricing page — "Talk to us")
- Identity theme fully defined (champagne gold / platinum / teal,
  slower layered motion) and Team-exclusive avatars (Crest, Halo, Onyx)
  — these light up automatically if/when real Team entitlements exist.
- **Reality check:** there is currently NO self-serve Team entitlement
  path in the backend and zero live Team entitlements. Team is a defined
  identity, not yet a purchasable product. No Team benefits beyond the
  identity/avatar layer are asserted anywhere in the product.

## Feasible with approval (small, honest changes)

1. **Paid sharing limits** — raise `SHARE_MAX_FILE_BYTES` /
   `SHARE_QUOTA_BYTES` for Pro/Team only. The knobs exist; per-tier
   enforcement is a small server change. Needs an approved pricing
   promise first (today's limits are uniform and communicated as such).
2. **More avatar exclusives** — the catalog is data-driven
   (`lib/membership/avatars.ts`); new Pro/Team avatars are a palette +
   pattern addition, no schema change.
3. **Invitee referral bonus** — explicitly NOT approved in this phase;
   the mechanism (one-time ledger grant) already exists if it ever is.

## Infrastructure-dependent (NOT feasible honestly today)

All file processing is **browser-local** — files never reach a FileFlow
server for conversion. Therefore the following familiar SaaS benefits
would be **fake** if promised now, and are not claimed anywhere:

- Priority processing queue / "faster conversions" — there is no server
  queue; the user's own device does the work.
- Server-side mega-file limits for tools — the browser engine's limits
  apply equally to every plan.
- Usage analytics dashboards — no product-events pipeline exists.
- Priority support SLA — no support operation exists to back it.

## Recommendations

1. Keep Pro's value story exactly as it is: **unlimited + identity**.
2. If Team is ever launched, its first real benefits should be built on
   the social layer that now exists (shared workspaces are out of scope
   here — chat is strictly 1:1 by design).
3. Approve per-tier sharing limits explicitly before advertising them;
   until then, uniform limits are communicated honestly in-product.
4. Do not promise queue speed, analytics or support until the matching
   infrastructure exists.
