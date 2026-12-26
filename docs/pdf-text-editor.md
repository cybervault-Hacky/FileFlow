# PDF Text Editor (Text tab) — genuine content-stream editing

Status: implemented on branch `arena/d5a6c3d2-fileflow`, PR pending review.
**Not merged, not deployed.** No migrations involved.

## What it does

A new **Text** tab inside the existing PDF Editor workspace
(`components/tools/PdfTextEditor.tsx`, wired from `PdfEditorWorkspace.tsx`).
Clicking highlighted text on the rendered page lets the user rewrite, delete,
resize (where safe), recolour, or re-add new text at any position, with
undo/redo and a true preview (the edited bytes are re-rendered), then export
through the existing credit gate and page-order composition.

**Editing is genuine**: the PDF content stream's text operators are rewritten
or removed. The original wording does not remain hidden under the new text —
verified by re-parsing outputs in tests (old strings absent, new strings
present, page count/sizes unchanged).

## Engine (`lib/pdf/`)

- `content-stream.ts` — byte-preserving PDF content-stream tokenizer/
  serializer. Segments tile the input exactly, so untouched operators are
  emitted byte-identical; inline images are opaque segments. Validated:
  byte-identical round-trip on generated documents.
- `text-edit.ts` — the editing engine:
  - Font decoding: WinAnsi/Standard encodings, `/Differences` via a glyph-list
    subset (+ `uniXXXX`/`uXXXX` fallbacks), ToUnicode CMaps (bfchar/bfrange),
    CID fonts via `/W` + `/DW` widths, simple-font `/Widths`.
  - `walkRuns` — tracks text state (cm/Tm/Td/T\*/Tf/Tc/Tw/Tz/TL/…) and records
    every shown string with its exact rendering origin. Origins were verified
    against pdf.js ground truth (`cm` + `Tm` + `TL` cases).
  - `alignItems` — order-preserving greedy alignment of pdf.js text items to
    runs: whole-run, multi-run, or clean single-run substring; anything else
    is **locked**, never guessed.
  - Strategies per edit:
    - **In-place** (simple Type1/MMType1/TrueType fonts): the original
      operators are rebuilt with the replacement re-encoded in the font's own
      encoding. Handles `Tj`, `TJ` (including cross-element substring surgery),
      `'`, `"` (semantics preserved), multi-run items (extra runs blanked).
      Optional colour wraps `q … Q`; font-size changes apply only when the
      governing `Tf` serves that run alone.
    - **Substitute** (font can't hold the text, or isn't inplace-eligible):
      original operators are deleted and a new block with an embedded standard
      font (Helvetica/Times/Courier × bold/italic) is appended; the `Tm` is
      solved so the rendering matrix matches the original (`scale⁻¹ × target ×
      CTM⁻¹`), including under `cm` transforms. Render-mode ≠ 0 text is refused.
    - **Insert**: new text appended at a clicked position with the same solve.
  - `applyTextEdits` validates everything up-front (stale `expectedText`,
    duplicate targets, unencodable characters are refused with honest
    errors), rebuilds touched pages with `flateStream`, then runs
    `verifyTextEdits`: reopens the output, checks page count and sizes,
    requires new text present and whole-run originals absent. Failure aborts
    the export — partial results are never downloadable.
  - Encrypted PDFs are rejected (`PdfProcessingError`, consistent with the
    rest of the editor).

## UI behaviour

- Page canvas centre (pdf.js render), thumbnails left (lazy-rendered),
  properties right, zoom + page navigation toolbar, undo/redo, Add-text mode.
- Solid outlines = editable spans; green = edited; dashed = locked (click for
  the reason). Whitespace-only items get no outline.
- Scanned/image pages (no runs) show an explicit notice and a link to the
  existing PDF OCR tool — no fake "editing". Insertions still work there.
- Export composes with the Pages tab: text edits apply first, then the page
  plan (reorder/rotate/duplicate/delete), via the parent's `compose` callback,
  and goes through the shared credit gate (`runExport`).

## Honest limitations

- Fonts that cannot be embedded in-browser fall back to substitute standard
  fonts (reported per edit in the panel).
- Characters outside WinAnsi (emoji, CJK, …) are refused with an explanation.
- Outlined/vectorised lettering, text inside images, and some complex layouts
  stay locked.
- Text rise (`Ts`) is not separately preserved in substitute mode; horizontal
  spacing state at end-of-stream may differ slightly.
- Font-size changes are refused when the text shares a `Tf` with neighbours.
- Cropped pages whose MediaBox origin isn't (0,0) may place insertions
  imprecisely (preview shows the truth; deletions are one click).

## QA

- `npm run test:pdftext` — 25 checks: tokenizer tiling/round-trip, inline
  images, escapes, CMap forms, walker origins vs pdf.js, alignment cases,
  in-place whole/substring/TJ/multi-run edits, substitute (+ `cm` origin),
  refusals (unencodable, stale text, shared-Tf size, verify-gate), colour,
  multi-page isolation, insertion placement, scanned-page honesty, and a
  pdf.js re-extraction cross-check.
- Full regression: all suites green (image 9, pdf 18, supabase 22, payments 21,
  membership 13, credits 13, social 10, developer 12, redeem 22, admin 12,
  billing 10, expansion 10, phaseb 13, phasec 28, pdftext 25 = 238).
- `tsc --noEmit` clean; `next build` passes; production server smoke:
  `/tools/pdf-editor` and `/` return 200.
- **Browser QA was NOT run**: this sandbox has no browser/Chromium, so canvas
  rendering, span geometry in a real browser, and the interactive flow are
  untested visually. All geometry was instead verified numerically against
  pdf.js in Node (origins, widths, viewport transforms). Human browser
  testing is required before merge.

## Files

- New: `lib/pdf/content-stream.ts`, `lib/pdf/text-edit.ts`,
  `components/tools/PdfTextEditor.tsx`, `scripts/test-pdftext.cjs`,
  `docs/pdf-text-editor.md`
- Modified: `components/tools/PdfEditorWorkspace.tsx` (Text tab + composition),
  `app/globals.css` (`.ffpdf-*` classes), `package.json` (`test:pdftext`),
  `.gitignore` (test build dir)
- No new dependencies; no API/schema changes; processing is browser-side only.
