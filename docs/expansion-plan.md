# FileFlow Feature Expansion — Implementation Plan

Ground rules (unchanged): **no AI anywhere** (no AI APIs/models/features), no demo
data, browser-local processing wherever practical, existing credit reservation
architecture reused, existing prices/membership logic untouched, PRs merged only
with explicit approval. Redeem codes `FILEFLOW404` (15 credits) and `PROFINDER`
(2-day Pro) verified live in the database (1 genuine use each, not disabled).

## Architecture audit (existing pieces reused)

- Engines: `lib/image/*` (`processImage`, converter/compressor/resizer,
  validation/sniffing, `canvasToVerifiedBlob`), `lib/pdf/*` (pdf-lib wrappers,
  page ranges, verified saves), `components/landing/UploadZone` (multi-file).
- Credits: workload formula (`lib/credits/pricing.ts`, base 8/op) + server
  quote/reserve/settle/refund via `useCreditGate`. Every new processing tool
  declares an honest workload (files, bytes, dimensions/pages, outputs) and
  uses the same gate — Pro/Team/Developer unlimited via the existing
  server-side resolver, guests free per existing behaviour.
- Tier (client limits only): `useMembership()` (server-verified).
- Discovery: `DashboardHome` already has search + category filter; new tools
  join via the `lib/tools.ts` registry automatically.
- Sharing: `file_shares` expiry (30d default) was unenforced until Phase B;
  Phase B adds enforced expiry, atomic download limits and optional
  scrypt-hashed passwords (migration `20261232000000_share_controls.sql`).

## Dependency evaluation

| Library | License | Size | Verdict |
|---|---|---|---|
| `fflate@0.8.4` | MIT | ~30 KB gzip (tree-shaken zip/unzip) | **Adopted** — ZIP create/extract. Central-directory pre-checks hand-rolled for zip-bomb/path-traversal safety. |
| `exifr@7.1.3` | MIT | ~1.3 MB unpacked | Skipped — a focused built-in JPEG/TIFF EXIF parser is smaller (0 KB) and unit-testable. |
| `tesseract.js@5.1.1` (+ `tesseract.js-core@5.1.1`) | Apache-2.0 | API bundled lazily (~67 KB); worker+core fetched from pinned jsDelivr URLs on first OCR run (~4 MB, browser-cached; nothing uploaded) | **Adopted (Phase B)** — mature v5 line; Node smoke test passes (`test:phaseb`). v7 assessed but v5 is the battle-tested browser build. |
| `@tesseract.js-data/eng@1.0.0` | MIT | `4.0.0_best_int/eng.traineddata.gz` 2.95 MB, served same-origin from `/public/ocr` | **Adopted (Phase B)** — exact filename Tesseract.js requests; LSTM-best-int data suits OEM 1. |
| `pdfjs-dist@6.5.438` | Apache-2.0 | main module lazy route chunk (~475 KB min); worker pinned jsDelivr (version-matched), fetched only for PDF OCR | **Adopted (Phase B)** — scanned-PDF rasterization + text-layer detection only; pdf-lib remains the editor engine. |

## Phase A (this increment) — implemented and tested

1. **Bulk Image Processing** (`bulk-processor`): multi-file queue over the
   existing engines; global convert/compress/resize + target-size mode;
   per-file format override; per-file progress, cancel, retry; individual
   downloads; Download-all-as-ZIP; original/final totals and saved bytes.
   Plan limits (client-presented, credits server-side): Free 10 files/batch,
   Pro 50, Team 100, Developer unlimited.
2. **Advanced Image Editor** (`image-editor`): crop (numeric + presets +
   aspect lock), rotate 90° steps, flip H/V, exact resize, background fill,
   live preview, undo/reset, export JPG/PNG/WebP.
3. **File Inspector** (`file-inspector`): name/ext/MIME/size, SHA-256
   (WebCrypto), image dimensions/alpha, JPEG EXIF (camera, dates,
   orientation, GPS flagged sensitive), PDF page count + document metadata,
   video duration/dimensions. Everything computed locally; nothing uploaded.
4. **ZIP Creator / Extractor** (`zip-creator`, `zip-extractor`): folder
   structure preserved (folder picker), custom archive name, streamed
   progress; extractor lists contents, per-file selection, traversal
   sanitization, central-directory bomb pre-checks (entry count + total
   uncompressed size caps) before any decompression.
5. **Advanced PDF Page Editor** (`pdf-editor`): reorder, rotate, delete,
   duplicate, extract selected pages, split to separate PDFs (ZIP), merge
   selected pages into one PDF; text/image watermark (opacity, rotation,
   9-point position, font size/colour); page numbers (`{n}`, `{n} / {total}`,
   custom tokens); metadata editor (title/author/subject/keywords/creator/
   producer/dates). pdf-lib cannot encrypt or decrypt PDFs — the UI states
   this plainly instead of faking a lock.
6. **Image Watermark Utility** (`image-watermark`): manual rectangle
   selection (drag + numeric), blur / solid-mask / excise / crop / custom
   overlay modes, blur intensity, before-after compare, JPG/PNG/WebP export.
   Explicitly limited to images the user owns/authorizes; UI copy states marks
   are hidden, never reconstructed, and third-party/platform/AI-provenance
   marks must not be targeted.
7. **Smart Presets** (in editor/bulk): factual standard sizes (Instagram,
   stories, YouTube thumbnail/channel, web, email, documents) + custom
   presets saved locally. Limits: Free 3 custom presets, paid tiers unlimited.
8. **SEO tool pages** (`/tools/[slug]`): unique metadata + substantive,
   per-tool content (capabilities, formats/limitations, how it works) with a
   working entry point to the in-app tool; sitemap included.
9. **Shareable results**: genuine "5 MB → 1.2 MB (−76%) with FileFlow" text
   via Web Share / clipboard on new tools' results. Files are never shared.

Credits: one existing-formula quote per operation/batch (see audit). Inspector
is a read-only local analysis charged like other signed-in Free operations;
guests follow the existing free-guest behaviour.

## Phase B — implemented and tested (this increment)

1. **Video Watermark Utility** (`video-watermark`): drag/numeric region,
   blur / solid / overlay masking over a chosen time window, canvas +
   `captureStream` + `MediaRecorder` recording in real time, audio routed
   via Web Audio (speaker silenced during capture) or element
   `captureStream` where exposed, cancel with refund. Output codec is
   probed (`MediaRecorder.isTypeSupported`: MP4 → WebM) and the UI shows
   an honest unavailable state when a browser can't record. Limits stated
   in-tool: real-time recording (tab must stay visible), 512 MB input cap,
   30-minute window cap, masks hide pixels — no reconstruction, owned
   content only. FFmpeg.wasm remains rejected (~30 MB core, high mobile
   memory) in favour of native APIs.
2. **PDF & Image OCR** (`pdf-ocr`): Tesseract.js LSTM (OEM 1) + PDF.js
   rasterization. Images are decoded and normalized to PNG; PDF pages
   are rasterized (scale 1–3, dimension/pixel caps) and pages with an
   embedded text layer are kept verbatim in scanned-only mode. Output is
   page-labelled `.txt` with word count + average confidence — explicitly
   not a searchable-PDF rebuild. English only; 200-page cap; first run
   downloads the pinned engine (~7 MB total, cached). A real recognition
   smoke test runs in `test:phaseb` (Node worker + repo screenshot).
3. **Visual Workflow Builder** (`workflow-builder`): add/remove/reorder/
   configure/validate steps (rotate-flip, %-crop, resize, convert,
   compress, target-size, rename), predicted output dimensions, genuine
   per-step execution over a batch with item/step progress, cancel,
   per-file results, optional ZIP. Save/rename (name field)/duplicate/
   delete/reuse via device-local storage keyed by account. Free: 2 saved,
   3 steps; paid: unlimited. One credit quote per run.
4. **Sharing upgrades**: sender-chosen expiry (1h/24h/7d/30d, enforced),
   recipient download limits consumed atomically by the
   `ff_consume_file_share_download` RPC (row-locked; sender previews
   don't consume), optional password (scrypt hash+salt server-only,
   verified with timing-safe compare; sender isn't re-prompted),
   download counts/last-downloaded tracking in Chat home + thread cards,
   effective status (revoked/expired/limit_reached) computed server-side,
   direct authenticated bucket reads dropped (API-minted 60s signed URLs
   only). Friend sharing, private bucket, notifications preserved.
   Migration: `20261232000000_share_controls.sql`.
5. **SEO/discovery**: registry entries for all three tools (Video tools /
   Automation tools categories + dashboard filters/icons), public
   `/tools/[slug]` pages and sitemap extended automatically (16 tools).

Credits: unchanged formula — one server-authoritative quote/reserve/
settle/refund per operation/run via the existing gate. No prices or
membership logic changed; no new paid benefits invented (workflow limits
are the previously documented Free/paid split).

### Browser compatibility & performance notes (Phase B)

- **Video**: needs `MediaRecorder` + `canvas.captureStream` (current
  Chrome/Edge/Firefox; Safari where MediaRecorder exists). MP4 output
  only where the platform encoder supports it (Safari/newer Chrome),
  else WebM. Recording is real-time and memory-bound by output size —
  4K/long windows can jank on phones; output-size scaling is offered.
- **OCR**: Tesseract.js needs WebAssembly + Web Workers (all modern
  browsers; SIMD used when available, non-SIMD fallback otherwise).
  PDF.js v6 needs a modern evergreen browser. First-run engine download
  (~7 MB) requires network access to jsDelivr; failures surface as
  honest errors with retry. Accuracy tracks scan quality.
- **Workflows**: same canvas limits as Phase A image tools (25 MB input,
  50 MP output); sequential per-file execution keeps memory flat.
- **Sharing**: server-side Node runtime (scrypt needs the Node crypto
  APIs already used by API routes); no client changes to storage model.

## Final QA audit — 2026-12-25 (Phase A + Phase B)

Scope: full code/security audit of PR #7 (`arena/8bd1ea06-fileflow`). Fixes
landed on this branch only; nothing merged, deployed, or applied to
production. Regression totals after fixes: **185/185** (172 prior + 13
Phase B), `tsc --noEmit` clean, production build passes.

### Browser QA — NOT RUN (environment limitation, stated plainly)

This sandbox has **no browser binary** (no Chromium/Chrome/Firefox, no
Playwright/Puppeteer caches, no Chromium system libraries — `ldconfig`
shows no libnss3/libatk/libgbm) and egress is restricted to an allowlist
(github/npm/pypi): jsDelivr, Playwright CDN and Google storage all return
`000`. A real-browser pass at 1440/1024/768/390/360px, with screenshots
and interactive media tests (video recording, PDF.js canvas rasterization,
Tesseract browser worker, drag interactions), therefore **could not be
executed here and is not claimed**. Substituted evidence: unit/integration
suites (incl. a real Tesseract.js recognition run in Node), production
build + HTTP/SSR smoke (all routes 200; unauthenticated API gates 401;
sitemap 17 URLs), and the static analyses below. **A manual real-browser
QA pass is required before merge** — checklist: the five viewports above;
Bulk/Editor/Inspector/ZIP/PDF-Editor happy + error paths; one short video
with audio and one without (export plays back; MP4 vs WebM honesty);
image OCR + multi-page scanned PDF (page labels, empty/rotated/low-res
pages, .txt download); workflow execution incl. mid-chain failure +
cancel; sharing expiry/limit/password/revoke flows with two real accounts.

### Defects found and fixed in this audit

1. **Password brute-force throttling (security).** The download route
   verified passwords with no attempt limit. Now: 5 failures lock password
   entry for 15 minutes (429 `password_locked`), counter resets on success
   (`password_failed_attempts`/`password_locked_until` columns, helpers in
   `lib/social/share-policy.ts`, enforced server-side in the download
   route; failed attempts never consume downloads). Covered by new unit +
   wiring tests.
2. **Non-active shares could pass the consume RPC (latent security).**
   `ff_consume_file_share_download` only denied revoked/expired, so an
   `'uploading'` row would have been downloadable. The app never creates
   such rows today (inserts go straight to `'active'` after upload), but
   the RPC now denies every non-`'active'` status (`not_ready`), and
   `effectiveShareStatus` reports `'uploading'` honestly instead of
   `'active'`.
3. **Weak storage-path randomness (hardening).** Share object paths used
   `Math.random()`; now `crypto.randomUUID()` (paths are capability-less
   behind the private bucket, but there is no reason for weak randomness).
4. **Revoke could fake success.** The revoke route ignored DB update
   errors and always returned `{status:"revoked"}`. It now returns
   `revoke_failed` (500) on failure and only then deletes the object.
5. **Vestigial storage policies (least privilege).** The Phase B migration
   now also drops `shared-files upload sender` / `shared-files delete
   sender` (they expected `'uploading'` rows; the app only ever uses the
   service role). All direct authenticated bucket access is gone.
6. **Sender locked out of own share at recipient limit (UI/server
   mismatch).** The server allows sender preview without consuming the
   limit, but Chat hid the download when the effective status was
   `limit_reached`. Both chat surfaces now allow sender preview at the
   limit (label says so honestly); recipients remain blocked.

### Verified sound (no change needed)

- **Expiry**: enforced server-side in the RPC (`expires_at <= now()` →
  denied + lazily flipped to `expired`); upload accepts only
  1h/24h/7d/30d; thread/list surfaces compute the same effective status.
- **Download limits**: row-locked (`SELECT … FOR UPDATE`) atomic consume;
  concurrent requests serialize and cannot overrun; sender previews and
  failed/unauthorized attempts consume nothing; non-participants get the
  same 404 as missing shares (no existence oracle).
- **Passwords**: scrypt (Node defaults, 64-byte key, 16-byte random salt),
  timing-safe compare, salt+hash only in DB, boolean-only in every API
  response, never logged (no `console.*` in share routes), never in URLs.
- **Revocation/authorization**: sender-only revoke deletes the object;
  signed URLs (60s) are minted only after participant + expiry + password
  + limit gates; previously minted URLs expire within 60s by design;
  bucket created `public=false`; no client code touches `shared-files`
  directly (service role only).
- **Credits/membership**: quote route re-verifies developer/paid status
  and recomputes Free cost server-side from a sanitized workload with
  balance checks; reserve/settle/refund unchanged. Tier batch file-count
  limits (Free 10/Pro 50/Team 100) remain **client-presented** by design
  with credit balance + workload caps as the server backstop — a Free
  account cannot run a batch it cannot pay for.
- **OCR assets**: versions pinned and matched — `tesseract.js@5.1.1` +
  `tesseract.js-core@5.1.1` (installed versions verified identical) and
  `pdfjs-dist@6.5.438`; URL construction verified against the installed
  `getCore.js` (directory corePath + `/tesseract-core-lstm.wasm.js`);
  English traineddata self-hosted. CDN unreachability surfaces as an
  honest error with retry in the workspace.
- **Performance/cleanup**: OCR engine code is a lazy async chunk
  (not in the tools page initial files; landing First Load JS 253 kB
  unchanged); no `SUPABASE_SERVICE_ROLE_KEY` string anywhere in client
  chunks; object-URL revoke call sites ≥ create call sites in all new
  workspaces; video recorder/Raf/AudioContext cleanup present; OCR
  worker terminated in `finally` (cancel-safe).

### Known pre-existing limitations (unchanged by this audit, flagged)

- **`file-converter` routes to the legacy labeled simulation workspace**
  (the only one of 16 tools without a real engine): it shows fake progress
  but states plainly in-UI "Local simulation only — no conversion happens
  yet", charges no credits, records no history, offers no download, and
  links to the real tools. Preserved per this audit's "preserve approved
  UI" rule; wiring it to the real image engine deserves its own approved
  change + browser QA.
- GET on the download endpoint consumes a recipient download (back-compat
  for unprotected shares); the UI uses POST.
- Previously issued signed URLs remain valid for up to 60s after revoke
  (inherent to signed URLs; documented in-tool).

### Migration safety review — `20261232000000_share_controls.sql` (UNAPPLIED)

Additive only: 4 new nullable/defaulted columns (`password_hash`,
`password_salt`, `max_downloads`, `password_failed_attempts`,
`password_locked_until` + `download_count`, `last_downloaded_at`,
`revoked_at`), one `SECURITY DEFINER` function with pinned
`search_path`, revoked from `public`/`anon`/`authenticated` and granted
to `service_role` only, and three `drop policy if exists` statements.
No tables/columns dropped, no data rewritten; existing shares keep
working (`download_count=0`, unlimited, no password) — with one intended
behavior change: expiry is now enforced, so shares already past
`expires_at` flip to `expired` on first access. Rollback: re-create the
three storage policies from `20261226000000` and drop the function +
columns (all additive, so rollback is clean). **Deploy procedure (run
only on explicit approval, execute in this order):**
`supabase link --project-ref dtcmuvqhkxvubsoihike` then
`supabase db push` (or paste the file into the Dashboard SQL editor) —
**before** deploying code that calls the RPC. Not executed in this audit.

## Preservation checklist

Landing page, Android hero, sidebar/animations, dashboard, settings, auth,
Friends, Chat, sharing, notifications, referrals, redeem codes, Developer
Control Center (incl. PR #7 analytics/Sign In), membership + credit systems,
payment architecture, existing image/PDF engines — all untouched except
additive registry/routing/discovery entries.
