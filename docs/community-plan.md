# FileFlow Community + Verified Creator Program — Plan & Implementation Notes

Phase C. Community is a **free, file/workflow-focused creator space** inside the
dashboard — not a general social network. There are no stories, reels, live
streams, public chat rooms, random entertainment feeds, or paid engagement of
any kind. Verification is **100% free for every tier** and is never influenced
by followers, likes, popularity, membership, payment, or account age.

## Architecture

| Layer | Implementation |
| --- | --- |
| Pages | `app/app/community/**` (`/app/community`, `/explore`, `/following`, `/creators`, `/post/[id]`, `/profile/[username]`, `/saved`, `/settings`, `/verification`) and `app/app/developer/verification` |
| UI | `components/community/*` (`FeedView`, `Composer`, `PostCard`, `PostDetailView`, `CreatorsView`, `ProfileView`, `SavedView`, `SettingsView`, `VerificationView`, `VerifiedBadge`, `CreatorAvatar`), `components/developer/VerificationCenter.tsx` |
| API | `app/api/community/**` (profile, follows, creators, feed, posts, assets, like/bookmark, bookmarks, collections, report, verification) and `app/api/developer/verification/**` |
| Shared libs | `lib/community/policy.ts` (validation, client-safe), `lib/community/trust-analysis.ts` (deterministic advisory analysis), `lib/community/server.ts` (service-role server helpers), `lib/community/client.ts` (browser client) |
| Database | Migration `20261233000000_community_verified_creators.sql` (additive; see below) |

Reused infrastructure (unchanged): `profiles`, `blocks`, `friendships`,
`notifications`, `moderation_reports`, `developer_accounts`,
`admin_membership_grants`, `account_restrictions`, `admin_audit_logs`,
`file_shares`, the Developer resolver in `lib/membership/resolve.ts`
(`isDeveloperUser`, `resolveIdentityTier`), and workflow validation in
`lib/workflows/workflow.ts`.

## Privacy model

- **Profiles** are public by default (`profiles.is_profile_public`); a private
  profile hides posts from non-followers and produces `pending` follow
  requests. Privacy is enforced in API routes **and** RLS (`community_profile_visible()`).
- **Posts** have visibility `public | followers | private` and status
  `draft | published`. Drafts and private posts are author-only; invisible
  posts return 404-style responses (no existence leak). Blocks sever
  visibility in both directions.
- **Bookmarks are always private** (owner-only RLS, no public read path).
  Collections are private unless the owner explicitly makes them public;
  public collections still only expose posts visible to each viewer.
- **Assets** live in a **new private bucket `community-assets`** — never the
  private chat `shared-files` bucket. Every download URL is a short-lived
  (3600s) signed URL minted by the API only after a visibility check.
- **Processed files are never auto-published**, and private Chat attachments
  or shared files can never become public resources. Publishing is always an
  explicit, confirmed action by the owner.
- **Verification evidence is deny-all to clients**: the five
  `creator_verification_*` tables have RLS enabled with **no client policies**;
  only service-role API routes (applicant-scoped or Developer-scoped) can read
  or write them. No government ID by default; never passwords, OTPs, or
  recovery codes.

## Follow semantics

- **Followers** are one-way public creator relationships (`creator_follows`).
  Public profile → `accepted` immediately. Private profile → `pending` until
  the creator accepts or rejects (notifications both ways).
- **Friends** remain the separate, mutual, private connection system
  (`friendships`) with private Chat — unchanged.
- No self-follows, no duplicate follows (unique pair + idempotent handling),
  unfollow is immediate, blocking removes the relationship effects, and all
  follow writes are rate-limited (100/hour) and server-authoritative.

## Posting rules

- Post types are limited to: processing showcase, workflow preset, file
  resource, productivity tutorial, file-utility tip, design/resource
  showcase, creator update.
- Title ≤ 120 chars, body ≤ 4000, category ≤ 60. External links must be
  http(s). Images ≤ 10 MB, files ≤ 25 MB, max 6 assets per post; MIME type is
  verified against the file signature server-side — client paths are never trusted.
- Drafts can be saved freely; **publishing requires explicit confirmation**
  in the composer. Edit/delete are author-only (server-checked).
- **Workflow posts carry configuration only**: steps are validated with
  `validateSavedWorkflow` (structure at Developer limits, then re-validated
  against the importing user's tier). No original files, private URLs,
  secrets, tokens, personal metadata, or processing history are ever stored.
  Importing saves a validated copy into the user's own Workflow Builder
  library — arbitrary code is never executed.
- Likes are unique per user with server-recomputed counts; bookmarks are
  private; both are rate-limited. Reports go into the existing
  `moderation_reports` pipeline. Comments are **deferred** (not shipped in
  this phase) because safe moderation (report/block/rate-limit) needs its
  own reviewed design.
- Posting consumes **no processing credits** — credits are only spent by
  actual processing operations, exactly as before.

## Discovery

- `/app/community` (aka `/following`): chronological, newest-first feed of
  followed creators' visible posts.
- `/app/community/explore`: transparent usefulness ordering — newest,
  most-saved, most-used signals — never follower-count-only and never an
  addictive engagement loop. Search across creators/posts/workflows/
  collections, category filters, cursor pagination, and honest
  empty/loading/error states with retry.

## Verified Creator criteria & evidence handling

- The badge means **identity verified + creator trust reviewed by FileFlow**
  (tooltip copy is exact). It is granted only after required checks pass
  **and a Developer human approves**. Popularity metrics never grant it.
- Application (`/app/community/verification`): display name, reason,
  category, portfolio/site links, up to 5 public profile links, an optional
  original-work explanation, and optional supporting info. Evidence items
  are links or statements only — visible solely to the applicant and
  authorized Developer reviewers.
- States: `pending → under_review ⇄ more_info_requested → approved |
  rejected`, plus `revoked` (badge) and `withdrawn` (applicant). One live
  application at a time (partial unique index), withdraw anytime while live,
  30-day reapply cooldown after rejection/revocation.
- Retention: evidence and decisions are retained for audit history; the
  applicant sees their own data and any applicant-visible reason, never
  internal notes. If stronger identity evidence is ever genuinely required,
  collection stops for a privacy/legal review first — by design, no such
  field exists today.

## Deterministic trust analysis (advisory only)

`analyzeCreatorTrust` in `lib/community/trust-analysis.ts` is pure,
rule-based, and makes **no AI calls and no numeric score**. Signals come
from real database data: email confirmation, portfolio/domain control
(including email-domain match, with free-mail domains exempt), evidence and
social-link counts, ownership statement, profile completeness, published
history (informational), confirmed violations (`account_restrictions`),
unverified reports (explicitly neutral — never treated as misconduct), and
rapid-follow spam velocity (≥50 follows/24h).

Guarantees (covered by `scripts/test-phasec.cjs`):

- Few followers, a new account, few posts, or free tier **never** cause a
  negative recommendation.
- Missing evidence → `request_more_info`; concerns without rejection grounds
  → `manual_review`; only ≥3 confirmed violations → `recommend_rejection`.
- `recommend_approval` requires confirmed email + portfolio/website +
  ≥1 published post and no concerns — and even then only **advises**; the
  Developer decides and the decision is audited. Analysis details are never
  shown publicly.

## Developer procedure (`/app/developer/verification`)

1. Every `/api/developer/verification*` route re-verifies the user with
   `isDeveloperUser` server-side; non-developers get 403 (the UI shows a
   denied state; there is no client bypass).
2. The inbox shows genuine counts (pending / under review / more info /
   approved / rejected / active & revoked badges) with search and status
   filters. Opening a `pending` application moves it to `under_review`.
3. The reviewer reads the application, evidence, signals, concerns, and
   missing-evidence list, then records one decision:
   - **Approve** — re-checks eligibility server-side, creates the badge row
     (`approved_by`, `approved_at`, identity-review and creator-trust-review
     outcomes) transactionally, writes audit, notifies the creator. The
     badge appears across profiles, posts, explore, lists, and cards.
   - **Reject** — requires an applicant-visible reason; internal notes stay
     hidden; sets the 30-day reapply cooldown; notifies the creator.
   - **Request more info** — stores the exact prompt; the creator is
     notified and can add evidence (which returns the application to
     `under_review`).
   - **Revoke** — requires a reason; removes the public badge, preserves the
     original approval + revocation audit records, notifies the creator, and
     does **not** suspend the account or any features.
4. Frontend state alone can never create a badge — only the decision route,
   after server-side Developer verification, writes badge rows.

## Moderation

Community reports reuse `moderation_reports`; blocking (`blocks`) hides
content both ways and is checked in every read path. Confirmed, upheld
violations are the only misconduct signal that can influence verification
outcomes; raw unverified reports never do.

## Migrations & release steps

| Migration | Status |
| --- | --- |
| `20261232000000_share_controls.sql` (Phase B, already merged in code) | **Not yet applied to production** — apply separately with explicit approval before relying on share controls in production. |
| `20261233000000_community_verified_creators.sql` (Phase C) | **Not applied anywhere.** Additive only: profile columns, `creator_follows`, `community_posts`, `community_post_assets`, `community_likes`, `community_bookmarks`, `community_collections`, `community_collection_items`, the five `creator_verification_*` tables, and the private `community-assets` bucket. No existing table or policy is altered destructively. |

Release checklist:

1. Review and approve this PR (do not merge without explicit approval).
2. Apply `20261232000000` (if not already applied) and then
   `20261233000000` via Supabase CLI (`db push`) or the Dashboard SQL editor.
3. Deploy; no new environment variables are required.
4. Verify: sign in → Community sidebar entry → publish a draft post →
   follow/unfollow (public + private request) → like/bookmark → submit a
   verification application → Developer Verification Center decisions.

## QA status (Phase C)

- `npm run test:phasec` — 28 checks (policy, cooldown, trust-analysis rules,
  workflow-config validation, migration/RLS deny-all assertions, wiring).
- Full regression — 213/213 checks across all suites (185 baseline + 28 new).
- TypeScript clean; production build passes; all Community pages return 200
  in an HTTP/SSR smoke test; Community APIs return clean JSON errors when
  unconfigured.
- **Real-browser QA was not run** in the build sandbox (no browser/Chromium
  available and browser downloads are egress-blocked), so no screenshots or
  interactive browser results are claimed. Browser verification is part of
  the release checklist above.
