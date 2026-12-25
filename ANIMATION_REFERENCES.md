# ANIMATION_REFERENCES.md — FileFlow Phase 1

Every repository below was cloned and inspected at source level (components,
variants, styles, `package.json`) before implementation. FileFlow is a fresh
Next.js 15 / React 19 / TypeScript project, so reference code was **adapted**
into a shared design system rather than copied wholesale. None of the six
repositories ships a LICENSE file; techniques were re-implemented in
FileFlow's own code (no verbatim assets, images or copy were reused), which
keeps Phase 1 safely within typical demo terms while crediting the original
techniques here.

Shared easing language across all adaptations: `[0.33, 1, 0.68, 1]`
(entrances) and `[0.76, 0, 0.24, 1]` (menus / transitions) — the same curves
Olivier Larose uses throughout the references.

---

## 1. Awwwards Landing Page
- **URL:** https://github.com/olivierlarose/awwwards-landing-page.git
- **Inspected:** `src/components/Landing/{index.jsx,animation.js}`,
  `src/components/Description/{index.jsx,animation.js}`,
  `src/components/Header/{index.jsx,animation.js,nav/*}`,
  `src/common/Magnetic/index.jsx`, `src/common/RoundedButton`,
  `src/components/SlidingImages/index.jsx`, `src/app/layout.js`,
  `package.json` (framer-motion 10, gsap, locomotive-scroll, sass)
- **Selected & where used:**
  - `Description/animation.js` `slideUp` (y 100% → 0, per-line delay) →
    `components/animations/TextReveal.tsx`, used for the hero headline
    ("Every file. / One *simple* / workflow.").
  - `Landing/animation.js` `slideUp` (y 300 → 0 entrance) → hero column
    entrances in `components/landing/Hero.tsx`.
  - `common/Magnetic` (GSAP `quickTo`, `elastic.out(1, 0.3)` release) →
    `components/animations/Magnetic.tsx` for hero CTAs, navbar CTA and
    pricing buttons.
  - Header `menuSlide` / `slide` variants → mobile curved menu (see §5).
  - `SlidingImages` scroll-linked x-transform columns → the format
    marquee rhythm in `components/landing/Sections.tsx` (flattened to a
    continuous strip; no photography needed for a utility product).
- **Dependencies:** framer-motion (already used everywhere). GSAP and
  locomotive-scroll were **not** installed — see adaptations.
- **Adaptations:** Magnetic re-implemented with Framer Motion springs
  (`useSpring`, stiffness 160 / damping 14) approximating the elastic
  release without GSAP. Locomotive Scroll (unmaintained beta) replaced by
  `lenis` (see §6). SCSS modules replaced by the global design-token CSS in
  `app/globals.css` to suit the warm-white/blue palette.

## 2. Next.js Framer Page Transition
- **URL:** https://github.com/olivierlarose/nextjs-framer-page-transition.git
- **Inspected:** `src/components/Layout/Curve/{index.jsx,anim.js,style.scss}`,
  `Layout/Stairs/*`, `Layout/Inner/*`, `src/pages/_app.js`,
  `package.json` (framer-motion 10, next 14, sass)
- **Selected & where used:**
  - `Curve` variant factory `curve(initialPath, targetPath)` + `text` /
    `translate` overlays → `components/animations/PageTransition.tsx`:
    a fixed SVG curve-sweep overlay plus a soft fade/slide of page content,
    keyed by `usePathname()` inside `AnimatePresence mode="wait"`.
- **Dependencies:** framer-motion only.
- **Adaptations:** The reference is a Pages-Router demo (`_app.js`).
  FileFlow uses the App Router, so the transition is driven from the root
  layout (`app/layout.tsx`) keyed on the pathname. Duration shortened
  (0.7s sweep, 0.45s content) so moving between landing → dashboard →
  workspace never feels blocked. `prefers-reduced-motion` disables it
  entirely. The `Stairs` and `Inner` (perspective-scale) variants were
  inspected but not used — too theatrical for a file utility.

## 3. Cards Parallax
- **URL:** https://github.com/olivierlarose/cards-parallax.git
- **Inspected:** `src/components/Card/index.jsx`, `src/app/page.js`,
  `src/data.js`, `package.json` (`@studio-freight/lenis`, framer-motion)
- **Selected & where used:**
  - Sticky stacking cards: shared `useScroll` progress scales each card to
    `targetScale = 1 - (remaining × 0.05)` while the next card scrolls over
    it; per-card `useScroll` scales the inner visual 2 → 1.
    → `components/landing/ToolsShowcase.tsx` — the six tool cards on the
    landing page, each with its own accent colour field, icon tile
    (inner scale), description and a working link to its workspace.
- **Dependencies:** framer-motion (+ lenis via §6).
- **Adaptations:** Photographs replaced by brand-colour panels with Lucide
  icons; cards carry real navigation (`/app/tools/<slug>`) instead of
  external "see more" links; stack offset tuned (`top: 96px + i×22px`) for
  the fixed navbar; `prefers-reduced-motion` flattens the scale.

## 4. 3D Distorted Glass Effect
- **URL:** https://github.com/olivierlarose/3d-distorted-glass-effect.git
- **Inspected:** `src/components/Scene/{Index.jsx,Model.js}`,
  `src/app/page.js`, `package.json`
  (`@react-three/fiber`, `@react-three/drei`, `leva`, `three` via drei)
- **Selected & where used:**
  - The *optical idea* — a torus with `MeshTransmissionMaterial` refracting
    the scene behind it — → `components/animations/DistortedGlass.tsx`,
    used selectively in exactly two places: the hero "Compressed" lens
    badge and as a sheen treatment concept on highlighted surfaces.
- **Dependencies:** none (intentionally — no three.js).
- **Adaptations:** Real refraction needs a WebGL scene; shipping
  three/fiber/drei (~600 KB+) for one decorative badge would harm the
  "excellent performance" requirement. Rebuilt as a DOM element:
  `backdrop-filter: blur + saturate`, gradient sheen that follows the
  pointer, and spring-driven `rotateX/rotateY` tilt with
  `transformPerspective`. `leva` debug controls and the `<Environment>`
  HDR preset were not carried over.

## 5. Curved Menu
- **URL:** https://github.com/olivierlarose/curved-menu.git
- **Inspected:** `src/components/header/{index.jsx,anim.js}`,
  `header/nav/{index.jsx,Link/*,Footer/*,Curve/index.jsx}`,
  `package.json` (framer-motion, gsap)
- **Selected & where used:**
  - `menuSlide` panel variant, staggered `slide` link variant and the
    animated SVG `Curve` edge (quadratic path morphing on open/exit) →
    the mobile menu in `components/layout/Navbar.tsx` (burger → dark
    panel with curved left edge, staggered display links, footer line).
- **Dependencies:** framer-motion only (GSAP not needed; the reference
  uses it only for the scroll-linked footer text).
- **Adaptations:** Desktop keeps a quiet inline nav with hover pills;
  the curved treatment is mobile-only, per the brief ("inspire navigation
  interactions, don't force curved navigation everywhere"). The dashboard
  sidebar uses its own calm active-pill design, with a spring slide-in
  drawer on mobile. The reference's `window.innerHeight` path math was
  made resize-safe with state + listeners.

## 6. Smooth Parallax Scroll
- **URL:** https://github.com/olivierlarose/smooth-parallax-scroll.git
- **Inspected:** `src/app/page.js` (Lenis + 4 `useTransform` columns),
  `src/app/layout.js`, `src/app/page.module.scss`, `package.json`
  (`@studio-freight/lenis`)
- **Selected & where used:**
  - Lenis rAF loop → `components/animations/SmoothScroll.tsx`, mounted in
    the root layout for the whole product.
  - Multi-speed `useTransform` columns → hero background word + upload
    card parallax and the floating format chips in
    `components/landing/Hero.tsx`; scroll-progress line in
    `HowItWorks`.
- **Dependencies:** `lenis` (the maintained successor package) + framer-motion.
- **Adaptations:** `@studio-freight/lenis` is deprecated in favour of
  `lenis`; the references also leak their rAF loops (no cleanup) — FileFlow
  cancels the loop and destroys the instance on unmount, adds anchor-link
  handling with navbar offset, and disables smooth scrolling under
  `prefers-reduced-motion`. The 12-image gallery was not reproduced;
  parallax is used only where it adds depth (hero, section reveals).

---

## Dependency summary (installed for FileFlow Phase 1)

| Package | Why | From reference |
|---|---|---|
| `framer-motion` ^12 | All variants, scroll-linked transforms, springs, AnimatePresence | Repos 1, 2, 3, 5, 6 |
| `lenis` ^1.3 | Smooth scrolling | Repos 3, 6 (modern package name) |
| `lucide-react` | Custom tool/UI iconography (no emoji icons) | — (product UI, not animation) |

Deliberately **not** installed: `gsap` (Magnetic re-implemented with
springs), `locomotive-scroll` (unmaintained beta), `three` /
`@react-three/*` / `leva` (glass effect rebuilt in DOM), `sass`
(global token CSS instead of SCSS modules).

All six repositories were accessible and inspected successfully.
