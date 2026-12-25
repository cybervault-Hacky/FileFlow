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

## Preservation checklist

Landing page, Android hero, sidebar/animations, dashboard, settings, auth,
Friends, Chat, sharing, notifications, referrals, redeem codes, Developer
Control Center (incl. PR #7 analytics/Sign In), membership + credit systems,
payment architecture, existing image/PDF engines — all untouched except
additive registry/routing/discovery entries.
