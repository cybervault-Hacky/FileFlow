# FileFlow

**Every file. One simple workflow.**

FileFlow is a premium file-utility SaaS: an editorial marketing landing page,
a polished application dashboard (`/app`), and tool workspaces.

**Phase 2:** the three image tools run a real in-browser processing engine
(Canvas API) with genuine downloadable outputs.

**Phase 3 (current):** the PDF Merger and PDF Splitter are also fully real,
powered by `pdf-lib` running entirely in the browser. Nothing is uploaded
anywhere, in any tool.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run test:image # image engine checks (sniffing, validation, math)
npm run test:pdf   # PDF engine checks (parser, merge, extract, encrypted)
```

## Image engine (Phase 2)

All processing happens locally in the browser via `createImageBitmap`
(with an `<img>` fallback) and Canvas encoding. No server, no uploads,
no `localStorage` for image data.

- `lib/image/image-validation.ts` — magic-byte type sniffing (never trusts
  filename/MIME), 25 MB per-file limit, decode test, dimension/pixel caps
- `lib/image/image-loader.ts` — `createImageBitmap` → `<img>` fallback decoder
- `lib/image/image-processor.ts` — decode → draw → encode core
- `lib/image/image-converter.ts` / `image-compressor.ts` / `image-resizer.ts`
  — per-tool operations over the core
- `lib/image/image-download.ts` — verified encoding (rejects silent format
  fallbacks), output filenames, object-URL lifecycle
- `components/tools/ImageWorkspace.tsx` — state machine:
  empty → validating → ready → processing → success/error, with real
  previews, size/dimension stats and downloads

Supported inputs: JPG, PNG, WEBP, GIF, AVIF, BMP (HEIC where the browser can
decode it). Outputs: JPG / PNG / WEBP. Transparent images convert to JPG on a
white background (called out in the UI). PNG stays lossless — the compressor
says so instead of pretending a quality slider shrinks PNG.

## PDF engine (Phase 3)

`pdf-lib` (MIT) is dynamic-imported, so its chunk loads only on the PDF
tool routes — landing, dashboard and image tools never pay for it.

- `lib/pdf/pdf-validation.ts` — `%PDF-` header sniffing (first 1024 bytes),
  50 MB/file limit, real parse via pdf-lib, encryption detection,
  2000-page caps per file / per merge
- `lib/pdf/page-ranges.ts` — strict 1-based range parser
  (`1-3`, `1,3,5`, `2-5,8,10-12`); rejects empty, reversed, duplicate
  and out-of-range selections with specific messages
- `lib/pdf/pdf-merger.ts` — ordered page copy preserving dimensions/orientation;
  output re-opened and page-count-verified before success (2,000-page total cap)
- `lib/pdf/pdf-splitter.ts` — extraction in requested order, one PDF or
  separate per-page PDFs, each output verified
- `lib/pdf/pdf-download.ts` — `merged-document.pdf`, `name-pages-2-5_8.pdf`,
  `name-page-3.pdf` naming
- `components/tools/PdfWorkspace.tsx` — merger/splitter state machines
  mirroring the image workspace (empty → validating → ready →
  processing → success/error), with the existing Up/Down reorder list

Known browser limitations: encrypted/password PDFs are detected and rejected
honestly (remove the password first); there are no page thumbnails (pdf-lib
cannot render pages — a PDF.js preview would add a worker bundle for
decoration, so page count + first-page size are shown instead); the per-file
50 MB limit is a practical browser-memory guardrail.

## Stack

- Next.js 15 (App Router) · React 19 · TypeScript
- `framer-motion` — entrances, page transitions, scroll-linked parallax
- `lenis` — smooth scrolling
- `lucide-react` — iconography
- Fontsource packages — self-hosted Inter / Space Grotesk / Instrument Serif

## Animation references

The motion system adapts techniques from six inspected reference
repositories (masked headline reveals, magnetic CTAs, curve page/menu
transitions, stacking parallax cards, distorted-glass optics, Lenis
parallax columns). See **[ANIMATION_REFERENCES.md](./ANIMATION_REFERENCES.md)**
for the per-repository breakdown, adaptations and dependency rationale.

## Structure

```
app/                      routes: / (landing), /app (dashboard),
                          /app/tools/[slug] (workspaces), /app/settings
lib/image/                Phase 2 processing engine (see above)
lib/pdf/                  Phase 3 PDF engine (see above)
components/
  animations/             TextReveal, Magnetic, Reveal, SmoothScroll,
                          PageTransition, DistortedGlass
  landing/                Hero, ToolsShowcase, Sections, UploadZone
  dashboard/              Sidebar, DashboardHome
  tools/                  ToolWorkspace (shared by all six tools)
  layout/                 Navbar (curved mobile menu), Footer, Logo
lib/tools.ts              tool catalogue + mock activity data
```
