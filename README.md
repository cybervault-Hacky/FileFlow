# FileFlow

**Every file. One simple workflow.**

Phase 1 — the complete creative frontend for FileFlow, a premium file-utility
SaaS: an editorial marketing landing page, a polished application dashboard
(`/app`), and reusable tool workspace UIs (image converter, compressor,
resizer, PDF merger, PDF splitter, file converter). File selection runs
entirely in local browser state — no uploads, accounts or processing yet.
Phase 2 will add real processing.

## Run it

```bash
npm install
npm run dev   # http://localhost:3000
npm run build # production build
```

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
components/
  animations/             TextReveal, Magnetic, Reveal, SmoothScroll,
                          PageTransition, DistortedGlass
  landing/                Hero, ToolsShowcase, Sections, UploadZone
  dashboard/              Sidebar, DashboardHome
  tools/                  ToolWorkspace (shared by all six tools)
  layout/                 Navbar (curved mobile menu), Footer, Logo
lib/tools.ts              tool catalogue + mock activity data
```
