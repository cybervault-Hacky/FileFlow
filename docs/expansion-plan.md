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
- Sharing: `file_shares` already has expiry (30d default); download limits and
  password protection are a Phase B migration (below).

## Dependency evaluation

| Library | License | Size | Verdict |
|---|---|---|---|
| `fflate@0.8.4` | MIT | ~30 KB gzip (tree-shaken zip/unzip) | **Adopted** — ZIP create/extract. Central-directory pre-checks hand-rolled for zip-bomb/path-traversal safety. |
| `exifr@7.1.3` | MIT | ~1.3 MB unpacked | Skipped — a focused built-in JPEG/TIFF EXIF parser is smaller (0 KB) and unit-testable. |
| `tesseract.js@7` | Apache-2.0 | core+`eng` fetched from CDN at runtime (~8 MB, user-downloaded, nothing uploaded) | **Phase B** — image OCR. Not browser-verifiable in the build sandbox; implement with in-browser tests. |
| `pdfjs-dist@6` | Apache-2.0 | 37 MB unpacked, lazy route chunk | **Phase B** — PDF page thumbnails + scanned-PDF OCR rasterization. Phase A page editor works from genuine pdf-lib page data (numbers/sizes/rotation) without raster thumbnails. |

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

## Phase B (next increment, documented — not faked)

- **Video Watermark Utility**: canvas + `captureStream`/`MediaRecorder`
  masking (blur/solid regions, time windows, cancel, audio via
  `AudioContext` — browser-dependent codecs, WebM/MP4). Needs browser QA
  (performance/memory differ sharply by device); implement after Phase A
  ships. FFmpeg.wasm rejected for now: ~30 MB core + high memory on mobile.
- **OCR (Tesseract.js)**: image OCR first, then scanned-PDF via pdfjs-dist
  rasterization. Conventional OCR engine only; limitations shown in UI.
- **Visual Workflow Builder**: deterministic step pipeline
  (resize → compress → convert → rotate/flip) executed by the existing
  engines, saved workflows per user. Free: 2 saved / 3 steps; Pro+: unlimited.
- **Sharing upgrades**: download limits + optional password (server-verified
  hash, signed download URLs), download tracking — additive migration on
  `file_shares`, friend sharing preserved.
- **Team features**: shared workflows/presets via existing team tier surface.

## Preservation checklist

Landing page, Android hero, sidebar/animations, dashboard, settings, auth,
Friends, Chat, sharing, notifications, referrals, redeem codes, Developer
Control Center (incl. PR #7 analytics/Sign In), membership + credit systems,
payment architecture, existing image/PDF engines — all untouched except
additive registry/routing/discovery entries.
