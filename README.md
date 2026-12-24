# FileFlow

**Every file. One simple workflow.**

FileFlow is a premium file-utility SaaS: an editorial marketing landing page,
a polished application dashboard (`/app`), and tool workspaces.

**Phase 2 (current):** the three image tools run a **real in-browser
processing engine** — files are decoded, converted, compressed and resized
locally with the Canvas API and downloaded as genuine output files. Nothing
is uploaded anywhere. PDF merger/splitter remain Phase 1 UI previews.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run test:image # engine logic checks (sniffing, validation, math)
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
components/
  animations/             TextReveal, Magnetic, Reveal, SmoothScroll,
                          PageTransition, DistortedGlass
  landing/                Hero, ToolsShowcase, Sections, UploadZone
  dashboard/              Sidebar, DashboardHome
  tools/                  ToolWorkspace (shared by all six tools)
  layout/                 Navbar (curved mobile menu), Footer, Logo
lib/tools.ts              tool catalogue + mock activity data
```
