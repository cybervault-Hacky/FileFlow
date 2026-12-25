# FileFlow Credits & Referrals

Server-authoritative credit accounting for signed-in Free users.
Pro/Team members are **never charged** (existing unlimited entitlement is
preserved); guests keep the existing free browser-local tools.

## Balances

| Bucket | Amount | Expiry |
| --- | --- | --- |
| Daily credits | 20 per UTC day, granted lazily on first use that day | Unused daily credits do **not** roll over — they expire at UTC midnight |
| Bonus credits | +40 per completed referral | Never expire |

Balances are always computed from the ledger, never from a mutable
counter: `credit_daily_allocations` (grant) − `consume` ledger entries −
active reservation holds. Spend order is **daily first, then bonus**.
Balances can never go negative (PL/pgSQL checks under row lock).

## Cost formula (deterministic — `lib/credits/pricing.ts`)

| Factor | Rule | Cap |
| --- | --- | --- |
| Base | 8 credits per operation | — |
| Extra input files | +4 each beyond the first | +40 |
| Total input size | +2 per full 10 MiB beyond the first 10 MiB | +20 |
| Image resolution | +2 per 4 MP beyond 4 MP | +12 |
| PDF pages | +2 per 10 pages beyond 10 pages | +20 |
| Extra output files | +2 each beyond the first | +20 |
| **Total cap** | | **120 credits** |

Examples: one small image = **8** · three small images = 16–20 ·
60-page PDF ≈ **18+** · splitting into 10 PDFs adds +18.

Workload numbers are declared by the browser (file count/sizes are known
client-side), sanitized to hard caps (`sanitizeWorkload`), and the price
is **recomputed server-side** with this same formula. The user sees the
exact cost and full breakdown and must confirm before anything is reserved.

## Transaction lifecycle

1. `POST /api/credits/quote` — read-only server quote (cost + breakdown +
   balances + insufficient flag).
2. Confirmation modal shows the exact cost; Cancel spends nothing.
3. `POST /api/credits/reserve` — atomic RPC `ff_reserve_credits` holds
   daily-then-bonus credits for 15 minutes (idempotent by key; concurrent
   requests serialize on the daily allocation row lock).
4. Processing runs locally in the browser.
5. `POST /api/credits/settle` — consumes the hold (`consume` ledger rows,
   daily first). Only successful processing is charged.
6. `POST /api/credits/refund` — failed/cancelled operations release the
   hold (`release` ledger rows, delta 0). Expired holds release automatically.

Every movement lands in `credit_ledger` with reservation id, bucket,
tool, breakdown, timestamp and an idempotency `operation_key`.

## Referrals

- Every user has a unique `referral_code` (server-generated) and link
  `https://fileflow-vert.vercel.app/auth/signup?ref=CODE` (redirects to
  `/signup?ref=CODE`).
- The inviter earns **40 bonus credits** only after the invited user
  (a) verifies their email and (b) completes their first successful
  operation. Signup alone earns nothing.
- Exactly once: `referrals.invited_id` is unique and the grant RPC
  (`ff_grant_referral_reward`) locks the row and writes one ledger entry
  with operation key `referral:<id>`.
- Self-referrals are rejected server-side; invalid codes are rejected;
  the client-submitted code is only ever a hint — attribution is resolved
  against `profiles.referral_code` by the server.
- The invited user receives no extra credits (not approved).

## Honest limitations

File processing is **browser-local**: a determined user can bypass the
client gate entirely (e.g. by calling the engine directly or blocking
API calls). The server is authoritative for balances, quotes,
reservations and rewards, and refuses over-balance reservations — but it
cannot prove a local conversion happened or charge for one it never saw.
When the credits API is unreachable the tools fail **open** (matching the
pre-existing usage-gate philosophy) so outages never break conversions;
no credits are deducted in that case. Declared workload metadata is
bounded by sanitization caps, not cryptographically verified.
