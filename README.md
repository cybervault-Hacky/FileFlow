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

## Accounts & history (Phase 4 — Supabase)

FileFlow uses Supabase for accounts and history **metadata only**. All file
processing stays in the browser: originals and outputs are never uploaded to
Supabase Storage (or anywhere else), and history rows store filenames,
formats, sizes and timestamps — never file contents.

- **Auth** (email/password): `/signup`, `/login`, `/forgot-password`,
  `/reset-password`. Session persists across reloads; `/app` and
  `/app/settings` are protected (server middleware + client guard), while
  **all tools under `/app/tools/*` keep working without an account**.
- **Profiles**: `public.profiles` (`id` = `auth.users.id`, `display_name`,
  timestamps), auto-created by a trigger on signup; editable in Settings.
- **History**: `public.file_history`, written (fire-and-forget) after each
  successful conversion/compression/resize/merge/split for signed-in users.
  A failed history write never blocks a download. Dashboard shows your own
  history with per-row delete and clear-all (password change lives in
  Settings too).
- **Row Level Security is mandatory and on**: users can read/insert/update
  only their own profile, and insert/read/delete only their own history
  rows (history rows have no UPDATE policy at all). The frontend never
  relies on client-side filtering for security.

### Setup (required once per Supabase project)

1. Create a project at [supabase.com](https://supabase.com) (or reuse one).
2. **SQL**: Dashboard → **SQL Editor** → paste
   [`supabase/migrations/20261224000000_fileflow_accounts_history.sql`](./supabase/migrations/20261224000000_fileflow_accounts_history.sql)
   → Run. (Or with the CLI: `supabase link` then `supabase db push`.)
3. **Auth settings** (Dashboard → Authentication → Providers → Email):
   enable the Email provider. Decide on **“Confirm email”**: on = users
   must click the emailed link before signing in (recommended); off =
   accounts are usable immediately. Either way the app handles both.
4. **Redirect URLs** (Authentication → URL Configuration): set **Site URL**
   to your production origin (e.g. `https://your-app.vercel.app`) and add to
   the allow list:
   `http://localhost:3000/login`, `http://localhost:3000/reset-password`,
   `https://your-app.vercel.app/login`,
   `https://your-app.vercel.app/reset-password`.
   (Wildcard `/**` on your own domains also works.)
5. **API keys** (Project Settings → API): copy the project URL and the
   publishable/anon key into your environment — never the service-role key
   in client code (the app never uses one).

### Environment variables

\`\`\`bash
# .env.local (local) — copy .env.example and fill in
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-or-anon-key
\`\`\`

For **Vercel**: Settings → Environment Variables → add both variables for
Production (and Preview if desired) → redeploy. Local dev is just
`npm run dev` with `.env.local` present.

**Without these variables** the app still runs: tools work fully, and the
auth/dashboard/settings surfaces honestly explain that sign-in isn’t
configured instead of faking a user.

Verify the Supabase layer with `npm run test:supabase` (unit tests for the
pure logic; live Auth/RLS behaviour requires a provisioned project).

**Google sign-in** buttons on `/login` and `/signup` use Supabase OAuth
(`/auth/callback` handles the PKCE exchange). They complete only after the
Google provider is enabled once in Supabase — see
[`GOOGLE_OAUTH_SETUP.md`](GOOGLE_OAUTH_SETUP.md) for the exact one-time
configuration (Google Cloud OAuth client + Supabase provider settings).

**Payments & subscriptions (Razorpay)** are implemented but ship disabled:
test-mode checkout, signature-verified webhooks, idempotent activation,
and server-enforced usage limits are all in place, while
`LIVE_PAYMENT_ENABLED` stays `false` until merchant credentials and
guardian approval land. Architecture, env vars, the signed-webhook test
demo, and the exact credential runbook live in
[`PAYMENTS.md`](PAYMENTS.md). Verify the payment layer with
`npm run test:payments`.

## Stack

- Next.js 15 (App Router) · React 19 · TypeScript
- `@supabase/supabase-js` + `@supabase/ssr` — Auth, profiles, history metadata (RLS-protected)
- `pdf-lib` — in-browser PDF merge/split (lazy-loaded on PDF tool routes only)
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
