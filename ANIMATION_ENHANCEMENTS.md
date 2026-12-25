# Animation Enhancements — Phase 5

Phase 5 is **strictly additive**: every previously approved layout, section,
animation and interaction from Phases 1–4 is preserved. Enhancements were
layered onto existing surfaces using the existing stack (framer-motion 12 +
Lenis + CSS). No dependency was added or removed.

## Audit baseline (pre-Phase-5 animation inventory)

- **Lenis** smooth scroll (`lerp 0.09`, dynamic import, manual rAF, anchor
  handling with −84 offset, reduced-motion opt-out).
- **PageTransition**: curve-sweep route transition + fade/slide.
- **TextReveal**: masked line-by-line hero headline.
- **Reveal**: scroll-triggered rise/fade for sections.
- **Magnetic**: spring hover pull on CTAs.
- **DistortedGlass**: DOM glass-lens badge (hero) with sheen + tilt.
- Hero parallax (FLOW outline type, upload card, chips), How-It-Works scroll
  progress line, format **marquee**, stacking parallax tool cards, FAQ height
  animation, UploadZone drag states, dashboard stagger entrances, Settings
  spring toggles, workspace status panels.

## Repositories inspected

All seven requested repositories were cloned (shallow) and read at component
level on 2026-12-24:

| Repository | License (verified in-repo) | Notes |
| --- | --- | --- |
| DavidHDev/react-bits | **MIT + Commons Clause v1.0** | Commons Clause restricts selling/hosting the software itself → **no code copied**; only generic techniques were studied and reimplemented originally. |
| magicuidesign/magicui | MIT | `border-beam`, `shimmer-button`, `number-ticker` studied; CSS/hook techniques adapted with credit (this file). |
| ibelick/motion-primitives | MIT | `spotlight`, `animated-background` (tabs), `animated-number`, `text-effect` studied and adapted with credit. |
| aceternity/ui | **Repository returned 404** (api.github.com, git and codeload all unreachable at audit time) | License/state unverifiable → nothing copied. The generic pointer-spotlight technique was implemented originally (it is also the Motion Primitives pattern above). |
| greensock/GSAP | Free "no charge" standard license (v3.15.1) | Inspected; **not adopted** (see Rejected). |
| motiondivision/motion | MIT | Monorepo containing `framer-motion` + `motion` packages. FileFlow already runs framer-motion 12.43 — the same runtime lineage the references import as `motion/react`. Migrating would be a pure rename/churn. **No change.** |
| darkroomengineering/lenis | MIT | Installed 1.3.32 already current. `anchors`/`autoRaf` options reviewed; existing manual rAF + custom anchor handler (offset −84) keeps approved behaviour, so no config change beyond a cleanup fix (below). |

## Components integrated (adapted, in FileFlow's idiom)

Original implementations against the installed framer-motion — no component
was pasted wholesale; techniques and CSS patterns were adapted to FileFlow's
tokens (blue/violet, existing easings) and constraints.

1. **`components/animations/Spotlight.tsx`** — ambient hero spotlight.
   Technique: Motion Primitives `Spotlight` (spring-smoothed pointer
   tracking, AbortController listener cleanup). Adapted: wide 560px,
   brand-blue radial at very low opacity, fades in only while the pointer is
   over the hero, layered between the existing grid/FLOW backdrop and the
   content. Renders nothing under reduced motion; listeners attach only for
   fine pointers (touch unaffected).
2. **Border beam** (`app/globals.css` `.border-beam`) — technique: Magic UI
   `BorderBeam` (MIT), reimplemented as pure CSS (`@property --beam-angle` +
   conic-gradient masked to the border; zero JS, no ticker). Colours adapted
   from Magic UI's orange/purple to FileFlow blue/violet; 7s rotation.
   Applied to the **Pro pricing card** and the **final CTA panel** only.
3. **Shimmer sweep** (`.btn-shimmer`) — technique: Magic UI `ShimmerButton`
   (MIT), calmed down: instead of a perpetual sparkle, a single soft sheen
   sweeps on **hover only**. Applied to the hero primary CTA.
4. **`components/animations/BlurReveal.tsx`** — word-by-word blur-in for
   section headings. Technique: the generic fade-in-blur word preset
   (cf. Motion Primitives `text-effect`, MIT), implemented originally with
   recursive child processing so serif-italic accent words keep their
   styling. Applied to four landing `<h2>`s (How It Works, Why FileFlow,
   Pricing, FAQ), layered inside the existing `Reveal` containers — the
   approved rise animation is untouched.
5. **Sliding pills** — technique: Motion Primitives `AnimatedBackground`
   (MIT). Reimplemented with framer-motion `layoutId` springs:
   - Dashboard tool-category filter (`DashboardHome.tsx`)
   - Workspace `Segmented` control (`components/tools/controls.tsx`) — every
     format/quality selector in the image & PDF tools gains the slide;
     end-state visuals (ink pill, white label, borders) are pixel-identical.
6. **`components/animations/AnimatedNumber.tsx`** — technique: Motion
   Primitives `AnimatedNumber` / Magic UI `NumberTicker` (MIT): spring-driven
   MotionValue rendered as text (no React re-renders). Used for the Recent
   Files count in the dashboard heading, so it animates on load, delete and
   clear. Static text under reduced motion.
7. **Card spotlight hover** (`.spotlight-card`) — pointer-tracked radial glow
   via CSS variables set from `onMouseMove` (no state, no re-render),
   applied to dashboard tool cards; disabled on touch (`hover: none`).

### Supporting fix: hydration-safe reduced motion

`components/animations/useReducedMotionSafe.ts` (new) + mechanical swap in
11 animation components. framer-motion's `useReducedMotion` reads
`matchMedia` on the first client render while the server renders `false`,
so components branching their initial render on it hydration-mismatch for
users with OS reduced-motion enabled. The wrapper reports `false` until
after mount, then adopts the real preference — post-mount behaviour is
identical, and the mismatch (reproduced in QA before the fix, gone after)
cannot occur. `SmoothScroll` intentionally keeps the raw hook (effect-only
usage, no render branch).

### Lenis

Config unchanged (`lerp 0.09`, manual rAF — needed for the −84 anchor
offset and to coexist with framer-motion's ticker discipline). One
correctness fix in `SmoothScroll.tsx`: the anchor click listener is now
registered synchronously and actually removed on cleanup (previously its
cleanup was returned from inside the async Lenis import, where React could
never call it).

## Files modified

- `app/globals.css` — `.border-beam`, `.btn-shimmer`, `.spotlight-card`
  (+reduced-motion rules).
- `components/animations/{Spotlight,BlurReveal,AnimatedNumber,useReducedMotionSafe}.tsx/ts` — new.
- `components/animations/{Magnetic,TextReveal,Reveal,PageTransition,DistortedGlass,SmoothScroll}.tsx` — safe-hook swap (+ SmoothScroll cleanup fix).
- `components/landing/Hero.tsx` — Spotlight layer, shimmer CTA, safe-hook.
- `components/landing/Sections.tsx` — BlurReveal headings, border-beam ×2.
- `components/landing/ToolsShowcase.tsx`, `components/layout/Navbar.tsx` — safe-hook swap only.
- `components/dashboard/DashboardHome.tsx` — filter pill, AnimatedNumber, card spotlight (+ a Phase-4 leftover literal-avatar fix found during QA).
- `components/tools/controls.tsx` — Segmented sliding pill.

Untouched: all engines (`lib/image`, `lib/pdf`), Supabase layer, auth,
routing, dashboard/settings behaviour, typography, layout, copy.

## Dependencies

**None added, none removed.** Everything builds on the installed
framer-motion 12.43 + lenis 1.3.32 + CSS.

## Bundle-size impact

Production build (Phase 4 → Phase 5 First Load JS): `/` 167→168 kB,
`/app` 232→234 kB, `/app/tools/[slug]` 243→243 kB, auth routes unchanged.
Net effect ≈ +1–2 kB — the new primitives are small and tree-shaken per
route; pdf-lib remains lazy as before.

## Performance & accessibility

- All pointer effects use springs/translates/opacity or CSS-var writes —
  no layout thrash, no React state on mousemove (Spotlight writes motion
  values; card spotlight writes CSS variables).
- Listeners/observers cleaned up (`AbortController` in Spotlight; fixed
  removal in SmoothScroll; framer-motion owns its own teardown).
- `prefers-reduced-motion`: beam rotation and shimmer CSS disabled;
  Spotlight/BlurReveal/AnimatedNumber render static content; Phase 4's
  device Reduce-motion setting (`MotionConfig`) still applies on top.
- Keyboard/ARIA: pills are motion spans inside real `<button>`s — focus,
  roles (`tablist`/`radiogroup`) and `aria-selected`/`aria-checked`
  behaviour unchanged; no new interactive elements.

## Components deliberately rejected

- **GSAP + ScrollTrigger** — free and capable, but framer-motion already
  covers every selected effect; a second ticker risks Lenis double-advance
  (Lenis docs warn against dual loops) and adds bundle for zero gain.
- **`motion` package migration** — same lineage as installed
  framer-motion 12; churn without benefit.
- **React Bits code** — MIT + Commons Clause (sale/hosting restrictions);
  only the generic blur-reveal technique was reimplemented. Its cursor,
  ASCII/decrypt and particle pieces also fail the "subtle, purposeful"
  brief.
- **Aceternity beams / 3D cards / moving borders / particle backgrounds** —
  official repo unreachable (404) at audit time, and the heavy treatments
  conflict with the calm aesthetic; one underlying pattern (spotlight) was
  used via Motion Primitives instead.
- **Magic UI animated-beam, MP morphing-dialog/dock/carousel/cursor/text
  scramble, custom cursors** — no matching surface in FileFlow, or
  decorative-only per quality standards.
- **Three.js/WebGL** — unjustified cost; the approved DOM glass adaptation
  already covers the one glass moment.

## Testing results

- `tsc --noEmit`: clean.
- `test:image` 9/9 · `test:pdf` 18/18 · `test:supabase` 15/15.
- Production build: passes (17 routes).
- Browser QA (headless Chromium, dev server): **12/12** —
  spotlight fades in on pointer (fine-pointer stubbed, since headless
  reports pointer:none) · shimmer CTA class present · border-beam animation
  running on Pro card · blur words reach opacity 1 in view · dashboard filter
  pill slides and still filters · Segmented pill switches format and the
  conversion still completes · PDF merge regression passes · reduced-motion
  emulation: spotlight suppressed, content intact, **zero hydration/console
  errors** · no horizontal overflow at 1440/1024/768/390/360 across `/`,
  `/login`, `/app`, `/app/settings`, image-converter and pdf-splitter ·
  screenshots inspected at 1440 and 390.
- Note: headless Chromium reports `pointer: none`, so the spotlight's
  fine-pointer guard was verified with a `matchMedia` stub; on real
  desktop browsers the native media query enables it.
