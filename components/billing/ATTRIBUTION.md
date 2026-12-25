# Creative 404 — source attribution & licence note

The fullscreen 404 experience (`/app/billing-unavailable` and the
global `app/not-found.tsx`) is built from the real files of
**olivierlarose/creative-404**
(<https://github.com/olivierlarose/creative-404>), integrated at the
project owner's explicit request and adapted to FileFlow's
Next.js 15 / React 19 / TypeScript stack:

| FileFlow location | Reference source |
|---|---|
| `components/billing/Scene.tsx` | `src/components/Scene.jsx` |
| `components/billing/Model.tsx` | `src/components/Model.jsx` |
| `public/medias/shards.glb` | `public/medias/shards.glb` (byte-for-byte, md5 `933f805c05134deb26f4eccfb595c7ed`) |
| `public/fonts/PPNeueMontreal-Regular.ttf` | `public/fonts/PPNeueMontreal-Regular.ttf` (byte-for-byte, md5 `31ef54609a15ba3eb2cfdd543d3bbdc1`) |
| Dynamic client-only scene load | `src/app/page.js` (`dynamic(..., { ssr: false })`) |

Dependencies from the reference stack, at React-19-compatible versions:
`three`, `@react-three/fiber` (v9), `@react-three/drei` (v10).
The reference's `leva` dev-control panel is not shipped; its original
default values are hardcoded as material props in `Model.tsx`.

Adaptations made while integrating: TypeScript types; the reference's
font URL (`PPNeueMontreal-Bold.otf`) does not exist in its repo, so
the shipped Regular font file is used; the 3D subtitle is passed as a
prop ("Billing portal not found" / "The link is broken"); transmission
resolution raised 300 → 1024 for crisp fullscreen refraction; the
group is shifted up so bottom-anchored FileFlow copy never collides
with the 3D "404"; the original `<Environment preset="city" />` HDR
is downloaded from a CDN at runtime and failed offline in browser QA
("Could not load potsdamer_platz_1k.hdr"), so it is replaced with an
equivalent local `Environment` + `Lightformer` env map (same purpose,
zero network, no console errors); shard float motion is disabled
under `prefers-reduced-motion`; FileFlow DOM copy and links overlay
the scene, and the whole page is a fixed, full-viewport layer.

## Licence warning

The reference repository ships **no LICENSE file** (GitHub reports
`license: null`), which means default copyright — all rights reserved
— applies to its code, model, and font. These files were copied into
this repository at the owner's explicit direction for this project.
Before any commercial production launch that relies on them, obtain
the author's permission and/or a licence in writing, or replace the
shards/font with owned equivalents. This note is not legal advice.
