"use client";
/** Text tab of the PDF editor: click embedded text on the rendered page to
 *  rewrite it inside the PDF content stream (lib/pdf/text-edit.ts). The
 *  original text operators are replaced or removed — nothing is painted
 *  over. Pages without a text layer (scans/images) get an honest notice
 *  and a pointer to PDF OCR; text that cannot be matched safely is shown
 *  locked with the reason, never guessed at. */
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Redo2, Trash2, Type, Undo2, X } from "lucide-react";
import { Field, inputStyle } from "./controls";
import {
  alignItems,
  applyTextEdits,
  familyFromBaseFont,
  listPageRuns,
  matApply,
  matInvert,
  pdfPageSizes,
  type Mat,
  type PageRun,
  type StandardFamily,
  type TextEdit,
  type TextInsertion,
} from "@/lib/pdf/text-edit";

/* ------------------------------------------------------------------ pdf.js */

interface PdfJsViewportLike {
  width: number;
  height: number;
  transform: number[];
}
interface PdfJsTextItemLike {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
  fontName?: string;
}
interface PdfJsPageLike {
  getViewport: (p: { scale: number }) => PdfJsViewportLike;
  render: (p: { canvasContext: CanvasRenderingContext2D; viewport: PdfJsViewportLike }) => { promise: Promise<void> };
  getTextContent: () => Promise<{ items: Array<{ str?: string; type?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean; fontName?: string }> }>;
}
interface PdfJsDocLike {
  numPages: number;
  getPage: (n: number) => Promise<PdfJsPageLike>;
  destroy: () => void;
}
interface PdfJsModuleLike {
  getDocument: (p: { data: Uint8Array }) => { promise: Promise<PdfJsDocLike> };
  GlobalWorkerOptions: { workerSrc: string };
}

let pdfJsPromise: Promise<PdfJsModuleLike> | null = null;
function loadPdfJs(): Promise<PdfJsModuleLike> {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const mod = (await import("pdfjs-dist")) as unknown as PdfJsModuleLike;
      const assets = await import("@/lib/ocr/assets");
      mod.GlobalWorkerOptions.workerSrc = assets.PDFJS_WORKER_URL;
      return mod;
    })();
  }
  return pdfJsPromise;
}

/* ------------------------------------------------------------------ helpers */

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

function rgbToHex(c: { r: number; g: number; b: number } | null): string {
  if (!c) return "#111318";
  const ch = (v: number) => clamp(Math.round(clamp(v, 0, 1) * 255), 0, 255).toString(16).padStart(2, "0");
  return `#${ch(c.r)}${ch(c.g)}${ch(c.b)}`;
}

interface PageInfo {
  pageIndex: number;
  items: PdfJsTextItemLike[];
  alignments: ReturnType<typeof alignItems>;
  runs: PageRun[];
}
interface ViewState {
  width: number;
  height: number;
  tx: number[];
}
interface Snapshot {
  edits: TextEdit[];
  insertions: TextInsertion[];
}

type EditAlignment = Extract<ReturnType<typeof alignItems>[number], { kind: "edit" }>;

function sameTarget(e: TextEdit, pageIndex: number, al: EditAlignment): boolean {
  return (
    e.pageIndex === pageIndex &&
    e.runOrdinals.join(",") === al.runOrdinals.join(",") &&
    e.substring?.start === al.substring?.start &&
    e.substring?.end === al.substring?.end
  );
}

/** Screen-space box for a pdf.js text item under viewport transform tx. */
function itemRect(
  item: PdfJsTextItemLike,
  tx: number[]
): { left: number; top: number; width: number; height: number } | null {
  const t = item.transform;
  if (!t || t.length < 6 || tx.length < 6) return null;
  const [a, b, c, d, e, f] = t;
  const dirLen = Math.hypot(a, b);
  const upLen = Math.hypot(c, d);
  if (!dirLen || !upLen || !Number.isFinite(dirLen) || !Number.isFinite(upLen)) return null;
  const dx = a / dirLen;
  const dy = b / dirLen;
  const ux = c / upLen;
  const uy = d / upLen;
  const corners: Array<[number, number]> = [
    [e, f],
    [e + dx * item.width, f + dy * item.width],
    [e + ux * item.height, f + uy * item.height],
    [e + dx * item.width + ux * item.height, f + dy * item.width + uy * item.height],
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    const sx = tx[0] * x + tx[2] * y + tx[4];
    const sy = tx[1] * x + tx[3] * y + tx[5];
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }
  const pad = 3;
  return {
    left: Math.max(0, Math.floor(minX - pad)),
    top: Math.max(0, Math.floor(minY - pad)),
    width: Math.max(6, Math.ceil(maxX - minX) + pad * 2),
    height: Math.max(6, Math.ceil(maxY - minY) + pad * 2),
  };
}

const FAMILIES: Array<{ value: StandardFamily; label: string }> = [
  { value: "helvetica", label: "Helvetica (sans-serif)" },
  { value: "times", label: "Times (serif)" },
  { value: "courier", label: "Courier (monospace)" },
];

const toolBtn: React.CSSProperties = { padding: "8px 12px", fontSize: 13 };

/* --------------------------------------------------------------- component */

export default function PdfTextEditor({
  file,
  compose,
  onExport,
  busy,
}: {
  file: File;
  /** Applies the editor's page-order plan to edited bytes (parent-owned). */
  compose: (bytes: Uint8Array) => Promise<File>;
  onExport: (label: string, work: () => Promise<{ filename: string; blob: Blob; size: number; pages: number }>) => void;
  busy: boolean;
}) {
  const [sourceBytes, setSourceBytes] = useState<Uint8Array | null>(null);
  const [pageSizes, setPageSizes] = useState<Array<{ width: number; height: number }>>([]);
  const [docReady, setDocReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState(1.25);
  const [pageInfo, setPageInfo] = useState<PageInfo | null>(null);
  const [view, setView] = useState<ViewState | null>(null);
  const [rendering, setRendering] = useState(false);

  const [edits, setEdits] = useState<TextEdit[]>([]);
  const [insertions, setInsertions] = useState<TextInsertion[]>([]);
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);

  const [selectedItem, setSelectedItem] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftSize, setDraftSize] = useState("12");
  const [draftColor, setDraftColor] = useState("#111318");
  const [draftFamily, setDraftFamily] = useState<StandardFamily>("helvetica");
  const [draftBold, setDraftBold] = useState(false);
  const [draftItalic, setDraftItalic] = useState(false);

  const [addMode, setAddMode] = useState(false);
  const [pendingInsert, setPendingInsert] = useState<{ x: number; y: number } | null>(null);
  const [insText, setInsText] = useState("");
  const [insSize, setInsSize] = useState("14");
  const [insColor, setInsColor] = useState("#111318");
  const [insFamily, setInsFamily] = useState<StandardFamily>("helvetica");
  const [insBold, setInsBold] = useState(false);
  const [insItalic, setInsItalic] = useState(false);

  const [panelError, setPanelError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const sourceDocRef = useRef<PdfJsDocLike | null>(null);
  const previewDocRef = useRef<PdfJsDocLike | null>(null);
  const previewBytesRef = useRef<Uint8Array | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const thumbsRef = useRef<HTMLDivElement | null>(null);
  const renderSeqRef = useRef(0);
  const fittedRef = useRef(false);

  /* ------------------------------------------------------------ lifecycle */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const sizes = await pdfPageSizes(bytes);
        if (cancelled) return;
        setSourceBytes(bytes);
        setPageSizes(sizes);
        const pdfjs = await loadPdfJs();
        if (cancelled) return;
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
        if (cancelled) {
          try { doc.destroy(); } catch { /* ignore */ }
          return;
        }
        sourceDocRef.current = doc;
        setDocReady(true);
      } catch (err) {
        if (!cancelled) {
          setInitError(
            err instanceof Error && /encrypt|password/i.test(err.message)
              ? "This PDF is password-protected — remove the password first, then edit its text. Nothing about the file was changed."
              : "The page preview couldn't load this PDF. Encrypted or damaged files are rejected; your file was not uploaded anywhere."
          );
        }
      }
    })();
    return () => {
      cancelled = true;
      const d = sourceDocRef.current;
      sourceDocRef.current = null;
      try { d?.destroy(); } catch { /* ignore */ }
      const p = previewDocRef.current;
      previewDocRef.current = null;
      previewBytesRef.current = null;
      try { p?.destroy(); } catch { /* ignore */ }
    };
  }, [file]);

  // Fit-to-width zoom once layout is known.
  useEffect(() => {
    if (!docReady || fittedRef.current) return;
    fittedRef.current = true;
    const stage = stageRef.current;
    const w = pageSizes[0]?.width;
    if (stage && w) {
      const avail = stage.clientWidth - 40;
      if (avail > 140) setZoom(clamp(avail / w, 0.35, 2.5));
    }
  }, [docReady, pageSizes]);

  // Per-page items + runs + alignment (always against the ORIGINAL bytes).
  useEffect(() => {
    if (!docReady || !sourceBytes || !sourceDocRef.current) return;
    if (pageIndex < 0 || pageIndex >= Math.max(1, pageSizes.length)) return;
    let cancelled = false;
    (async () => {
      try {
        const page = await sourceDocRef.current!.getPage(pageIndex + 1);
        const tc = await page.getTextContent();
        const items: PdfJsTextItemLike[] = [];
        for (const raw of tc.items) {
          if (typeof raw.str !== "string") continue; // skip marked-content markers
          items.push({
            str: raw.str,
            transform: raw.transform ?? [1, 0, 0, 1, 0, 0],
            width: raw.width ?? 0,
            height: raw.height ?? 0,
            hasEOL: raw.hasEOL,
            fontName: raw.fontName,
          });
        }
        let runs: PageRun[] = [];
        try {
          runs = (await listPageRuns(sourceBytes, pageIndex)).runs;
        } catch {
          runs = [];
        }
        if (cancelled) return;
        setPageInfo({ pageIndex, items, alignments: alignItems(runs, items), runs });
      } catch {
        if (!cancelled) setPageInfo({ pageIndex, items: [], alignments: [], runs: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docReady, sourceBytes, pageIndex, pageSizes.length]);

  async function ensurePreviewDoc(bytes: Uint8Array): Promise<PdfJsDocLike | null> {
    if (previewDocRef.current && previewBytesRef.current === bytes) return previewDocRef.current;
    const pdfjs = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    const old = previewDocRef.current;
    previewDocRef.current = doc;
    previewBytesRef.current = bytes;
    try { old?.destroy(); } catch { /* ignore */ }
    return doc;
  }

  // Main canvas render: preview bytes when edits exist, else the original.
  useEffect(() => {
    if (!docReady) return;
    let cancelled = false;
    const seq = ++renderSeqRef.current;
    (async () => {
      setRendering(true);
      try {
        const doc = previewBytes ? await ensurePreviewDoc(previewBytes) : sourceDocRef.current;
        if (!doc || cancelled || seq !== renderSeqRef.current) return;
        const page = await doc.getPage(pageIndex + 1);
        if (cancelled || seq !== renderSeqRef.current) return;
        const viewport = page.getViewport({ scale: zoom });
        const canvas = canvasRef.current;
        if (!canvas || cancelled || seq !== renderSeqRef.current) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(viewport.width * dpr));
        canvas.height = Math.max(1, Math.round(viewport.height * dpr));
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, viewport.width, viewport.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        if (cancelled || seq !== renderSeqRef.current) return;
        setView({ width: viewport.width, height: viewport.height, tx: viewport.transform.slice() });
      } catch {
        if (!cancelled && seq === renderSeqRef.current) {
          setPanelError("The page preview failed to render. Your edits are kept — try zooming or switching pages.");
        }
      } finally {
        if (seq === renderSeqRef.current) setRendering(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docReady, pageIndex, zoom, previewBytes]);

  // Lazy thumbnails via IntersectionObserver.
  useEffect(() => {
    if (!docReady || !pageSizes.length) return;
    const root = thumbsRef.current;
    const doc = sourceDocRef.current;
    if (!root || !doc) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          const canvas = en.target as HTMLCanvasElement;
          io.unobserve(canvas);
          const idx = Number(canvas.dataset.thumbPage ?? "0");
          void (async () => {
            try {
              const size = pageSizes[idx];
              if (!size) return;
              const page = await doc.getPage(idx + 1);
              const viewport = page.getViewport({ scale: 128 / size.width });
              canvas.width = Math.max(1, Math.round(viewport.width));
              canvas.height = Math.max(1, Math.round(viewport.height));
              const ctx = canvas.getContext("2d");
              if (!ctx) return;
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              await page.render({ canvasContext: ctx, viewport }).promise;
            } catch {
              /* thumbnail blank is acceptable */
            }
          })();
        }
      },
      { root, rootMargin: "260px" }
    );
    root.querySelectorAll("canvas[data-thumb-page]").forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [docReady, pageSizes]);

  /* -------------------------------------------------------------- derived */

  const pageReady = !!pageInfo && pageInfo.pageIndex === pageIndex;
  const selAlignment =
    selectedItem != null && pageReady ? pageInfo!.alignments[selectedItem] : undefined;
  const selEdit: EditAlignment | undefined = selAlignment?.kind === "edit" ? selAlignment : undefined;
  const existingEdit = selEdit ? edits.find((e) => sameTarget(e, pageIndex, selEdit)) : undefined;

  const editableCount = pageReady
    ? pageInfo!.alignments.filter((a, i) => a.kind === "edit" && pageInfo!.items[i].str.trim()).length
    : 0;
  const hasLockedText = pageReady
    ? pageInfo!.alignments.some((a, i) => a.kind === "locked" && pageInfo!.items[i].str.trim())
    : false;
  const isScannedPage = pageReady && pageInfo!.runs.length === 0;

  // Seed the properties form whenever the selection changes.
  useEffect(() => {
    if (selectedItem == null || !pageInfo || pageInfo.pageIndex !== pageIndex) return;
    const al = pageInfo.alignments[selectedItem];
    if (!al || al.kind !== "edit") return;
    const existing = edits.find((e) => sameTarget(e, pageIndex, al));
    setDraftText(existing ? existing.newText : al.expectedText);
    setDraftSize(String(existing?.fontSize ?? Math.round(al.fontSize * 2) / 2));
    setDraftColor(existing?.colorHex ?? rgbToHex(al.fillColor));
    const fam = familyFromBaseFont(pageInfo.runs.find((r) => r.ordinal === al.runOrdinals[0])?.font?.baseFont ?? "");
    setDraftFamily(existing?.fontFamily ?? fam.family);
    setDraftBold(existing?.fontBold ?? fam.bold);
    setDraftItalic(existing?.fontItalic ?? fam.italic);
    setPanelError(null);
    // edits/pageIndex intentionally excluded: re-seeding mid-typing would clobber drafts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItem, pageInfo]);

  /* ------------------------------------------------------------- mutators */

  async function commit(
    nextEdits: TextEdit[],
    nextInsertions: TextInsertion[],
    message: (report: Array<{ id: string; strategy: string }>) => string
  ): Promise<boolean> {
    if (!sourceBytes) return false;
    setPanelError(null);
    setStatus(null);
    try {
      const res = await applyTextEdits(sourceBytes, nextEdits, nextInsertions);
      setUndoStack((s) => [...s.slice(-29), { edits, insertions }]);
      setRedoStack([]);
      setEdits(nextEdits);
      setInsertions(nextInsertions);
      setPreviewBytes(nextEdits.length || nextInsertions.length ? res.bytes : null);
      setStatus(message(res.report));
      return true;
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "That change couldn't be applied safely. Nothing was modified.");
      return false;
    }
  }

  async function applyDraft() {
    const al = selEdit;
    if (!al || !pageInfo) return;
    const size = parseFloat(draftSize);
    const sizeChanged = al.canChangeSize && Number.isFinite(size) && Math.abs(size - al.fontSize) > 0.01;
    const colorChanged = al.canChangeColor && draftColor.toLowerCase() !== rgbToHex(al.fillColor).toLowerCase();
    const fam = familyFromBaseFont(pageInfo.runs.find((r) => r.ordinal === al.runOrdinals[0])?.font?.baseFont ?? "");
    const familyChanged = draftFamily !== fam.family || draftBold !== fam.bold || draftItalic !== fam.italic;
    if (draftText === al.expectedText && !sizeChanged && !colorChanged && !familyChanged) {
      if (!existingEdit) {
        setStatus("No change to save — the text is already exactly this.");
        return;
      }
      await commit(edits.filter((e) => e.id !== existingEdit.id), insertions, () => "Edit removed — the original text is back.");
      return;
    }
    const edit: TextEdit = {
      id: existingEdit?.id ?? uid(),
      pageIndex,
      runOrdinals: al.runOrdinals,
      ...(al.substring ? { substring: al.substring } : {}),
      expectedText: al.expectedText,
      newText: draftText,
      ...(sizeChanged ? { fontSize: size } : {}),
      ...(colorChanged ? { colorHex: draftColor } : {}),
      fontFamily: draftFamily,
      fontBold: draftBold,
      fontItalic: draftItalic,
    };
    const next = existingEdit ? edits.map((e) => (e.id === existingEdit.id ? edit : e)) : [...edits, edit];
    await commit(next, insertions, (rep) => {
      const r = rep.find((x) => x.id === edit.id);
      return r?.strategy === "substitute"
        ? "Applied — re-set in a substitute font at the same position, because the original font can't hold this text."
        : "Applied — edited in place, keeping the original font.";
    });
  }

  async function deleteDraft() {
    const al = selEdit;
    if (!al) return;
    if (existingEdit && existingEdit.newText === "") {
      setStatus("This text is already deleted (Undo brings it back).");
      return;
    }
    const edit: TextEdit = {
      id: existingEdit?.id ?? uid(),
      pageIndex,
      runOrdinals: al.runOrdinals,
      ...(al.substring ? { substring: al.substring } : {}),
      expectedText: al.expectedText,
      newText: "",
    };
    const next = existingEdit ? edits.map((e) => (e.id === existingEdit.id ? edit : e)) : [...edits, edit];
    await commit(next, insertions, () => "Text deleted from the PDF itself (Undo brings it back).");
  }

  async function undo() {
    const prev = undoStack[undoStack.length - 1];
    if (!prev || !sourceBytes) return;
    setPanelError(null);
    setStatus(null);
    try {
      const res = await applyTextEdits(sourceBytes, prev.edits, prev.insertions);
      setRedoStack((s) => [...s, { edits, insertions }]);
      setUndoStack((s) => s.slice(0, -1));
      setEdits(prev.edits);
      setInsertions(prev.insertions);
      setPreviewBytes(prev.edits.length || prev.insertions.length ? res.bytes : null);
      setStatus("Undone.");
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Undo failed — your edits are unchanged.");
    }
  }

  async function redo() {
    const next = redoStack[redoStack.length - 1];
    if (!next || !sourceBytes) return;
    setPanelError(null);
    setStatus(null);
    try {
      const res = await applyTextEdits(sourceBytes, next.edits, next.insertions);
      setUndoStack((s) => [...s, { edits, insertions }]);
      setRedoStack((s) => s.slice(0, -1));
      setEdits(next.edits);
      setInsertions(next.insertions);
      setPreviewBytes(next.edits.length || next.insertions.length ? res.bytes : null);
      setStatus("Redone.");
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Redo failed — your edits are unchanged.");
    }
  }

  async function addInsertion() {
    if (!pendingInsert || !insText.trim()) return;
    const size = parseFloat(insSize);
    const ins: TextInsertion = {
      id: uid(),
      pageIndex,
      x: pendingInsert.x,
      y: pendingInsert.y,
      text: insText,
      fontSize: Number.isFinite(size) && size > 0 ? clamp(size, 4, 200) : 14,
      colorHex: insColor,
      fontFamily: insFamily,
      fontBold: insBold,
      fontItalic: insItalic,
    };
    const ok = await commit(edits, [...insertions, ins], () => "Text added at the clicked position — the preview shows exactly where it lands in the export.");
    if (ok) {
      setPendingInsert(null);
      setInsText("");
      setAddMode(false);
    }
  }

  async function deleteInsertion(id: string) {
    await commit(edits, insertions.filter((i) => i.id !== id), () => "Added text removed.");
  }

  /* ------------------------------------------------------------ navigation */

  function goToPage(i: number) {
    const next = clamp(i, 0, Math.max(0, pageSizes.length - 1));
    setSelectedItem(null);
    setPendingInsert(null);
    setPanelError(null);
    setPageIndex(next);
  }

  function fitZoom() {
    const stage = stageRef.current;
    const w = pageSizes[pageIndex]?.width;
    if (!stage || !w) return;
    setZoom(clamp((stage.clientWidth - 40) / w, 0.35, 3));
  }

  function onStageClick(e: React.MouseEvent) {
    if (!addMode || !view || !wrapRef.current) return;
    const tx = view.tx;
    if (tx.length < 6) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const inv = matInvert({ a: tx[0], b: tx[1], c: tx[2], d: tx[3], e: tx[4], f: tx[5] } satisfies Mat);
    if (!inv) return;
    const p = matApply(inv, cx, cy);
    setPendingInsert({ x: round2(p.x), y: round2(p.y) });
    setPanelError(null);
  }

  function exportNow() {
    onExport("Saving edited PDF…", async () => {
      if (!sourceBytes) throw new Error("The document is still loading.");
      const { bytes } = await applyTextEdits(sourceBytes, edits, insertions);
      const composed = await compose(bytes);
      const blob = new Blob([await composed.arrayBuffer()], { type: "application/pdf" });
      return {
        filename: file.name.replace(/\.pdf$/i, "") + "-text-edited.pdf",
        blob,
        size: blob.size,
        pages: pageSizes.length,
      };
    });
  }

  /* ------------------------------------------------------------------ UI */

  if (initError) {
    return (
      <div>
        <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Text — edit the words themselves</p>
        <div className="ffpdf-notice" role="alert" style={{ marginTop: 12 }}>{initError}</div>
      </div>
    );
  }

  const canExport = (edits.length > 0 || insertions.length > 0) && !!sourceBytes;
  const selRun = selEdit && pageInfo ? pageInfo.runs.find((r) => r.ordinal === selEdit.runOrdinals[0]) : undefined;
  const markerPt =
    pendingInsert && view && view.tx.length >= 6
      ? matApply({ a: view.tx[0], b: view.tx[1], c: view.tx[2], d: view.tx[3], e: view.tx[4], f: view.tx[5] }, pendingInsert.x, pendingInsert.y)
      : null;

  return (
    <div>
      <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Text — edit the words themselves</p>
      <p className="ffpdf-hint" style={{ margin: "0 0 14px" }}>
        Click any highlighted text on the page to rewrite it. Changes are written into the PDF&apos;s text operators — the old
        wording is removed from the file, not painted over. Nothing leaves this device.
      </p>

      <div className="ffpdf-workspace">
        {/* thumbnails */}
        <div className="ffpdf-thumbs" ref={thumbsRef} aria-label="Page thumbnails">
          {pageSizes.map((_, i) => (
            <button
              key={i}
              type="button"
              className={`ffpdf-thumb${i === pageIndex ? " ffpdf-thumb-active" : ""}`}
              onClick={() => goToPage(i)}
              aria-label={`Go to page ${i + 1}`}
              aria-current={i === pageIndex ? "true" : undefined}
            >
              <canvas data-thumb-page={i} width={128} height={172} />
              <span>{i + 1}</span>
            </button>
          ))}
        </div>

        {/* stage */}
        <div style={{ minWidth: 0 }}>
          <div className="ffpdf-toolbar" role="toolbar" aria-label="Text editor tools">
            <button type="button" className="btn btn-ghost" style={toolBtn} disabled={pageIndex === 0} onClick={() => goToPage(pageIndex - 1)} aria-label="Previous page">
              <ChevronLeft size={15} aria-hidden />
            </button>
            <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
              Page
              <input
                key={`pg-${pageIndex}`}
                type="number"
                min={1}
                max={pageSizes.length || 1}
                defaultValue={pageIndex + 1}
                aria-label="Page number"
                style={{ ...inputStyle, width: 58, padding: "5px 8px" }}
                onBlur={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) goToPage(v - 1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
              />
              / {pageSizes.length}
            </label>
            <button type="button" className="btn btn-ghost" style={toolBtn} disabled={pageIndex >= pageSizes.length - 1} onClick={() => goToPage(pageIndex + 1)} aria-label="Next page">
              <ChevronRight size={15} aria-hidden />
            </button>
            <span style={{ width: 8 }} aria-hidden />
            <button type="button" className="btn btn-ghost" style={toolBtn} onClick={() => setZoom((z) => clamp(z / 1.25, 0.3, 4))} aria-label="Zoom out">−</button>
            <span style={{ fontSize: 13, minWidth: 46, textAlign: "center" }} aria-live="polite">{Math.round(zoom * 100)}%</span>
            <button type="button" className="btn btn-ghost" style={toolBtn} onClick={() => setZoom((z) => clamp(z * 1.25, 0.3, 4))} aria-label="Zoom in">+</button>
            <button type="button" className="btn btn-ghost" style={toolBtn} onClick={fitZoom}>Fit</button>
            <span style={{ flex: 1 }} aria-hidden />
            <button
              type="button"
              className={addMode ? "btn btn-blue" : "btn btn-ghost"}
              style={toolBtn}
              aria-pressed={addMode}
              onClick={() => {
                setAddMode((v) => !v);
                setPendingInsert(null);
              }}
            >
              <Type size={14} aria-hidden /> Add text
            </button>
            <button type="button" className="btn btn-ghost" style={toolBtn} disabled={!undoStack.length || busy} onClick={() => void undo()} aria-label="Undo">
              <Undo2 size={14} aria-hidden /> Undo
            </button>
            <button type="button" className="btn btn-ghost" style={toolBtn} disabled={!redoStack.length || busy} onClick={() => void redo()} aria-label="Redo">
              <Redo2 size={14} aria-hidden /> Redo
            </button>
          </div>

          {isScannedPage && (
            <div className="ffpdf-notice" role="note">
              <strong>No selectable text on page {pageIndex + 1}.</strong> This page appears to be scanned or image-based, so its
              lettering isn&apos;t stored as editable text and can&apos;t be rewritten as text. You can still add new text with
              “Add text” above, or extract the page&apos;s words with{" "}
              <a href="/tools/pdf-ocr" style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }}>PDF OCR</a>.
            </div>
          )}
          {pageReady && !isScannedPage && editableCount === 0 && hasLockedText && (
            <div className="ffpdf-notice" role="note">
              This page&apos;s text couldn&apos;t be matched safely to its text operators (see the dashed outlines) — it may use
              outlined letters or an unusual font encoding. Nothing has been changed; click a dashed outline for details.
            </div>
          )}
          {addMode && (
            <div className="ffpdf-notice" role="note" style={{ borderColor: "#c7d7fe", background: "#eef3ff", color: "#1e3a8a" }}>
              Click anywhere on the page to place new text there, then type it in the panel.
            </div>
          )}

          <div className={`ffpdf-stage${addMode ? " ffpdf-stage-add" : ""}`} ref={stageRef}>
            <div
              className={`ffpdf-pagewrap${addMode ? " ffpdf-addmode" : ""}`}
              ref={wrapRef}
              style={view ? { width: view.width } : undefined}
              onClick={onStageClick}
            >
              <canvas ref={canvasRef} aria-label={`Page ${pageIndex + 1} preview`} />
              {view &&
                pageReady &&
                pageInfo!.items.map((item, idx) => {
                  if (!item.str.trim()) return null;
                  const rect = itemRect(item, view.tx);
                  if (!rect) return null;
                  const al = pageInfo!.alignments[idx];
                  const isSel = selectedItem === idx;
                  const isEdited = al?.kind === "edit" && edits.some((e) => sameTarget(e, pageIndex, al));
                  const cls = [
                    "ffpdf-span",
                    al?.kind === "locked" ? "ffpdf-span-locked" : "",
                    isEdited ? "ffpdf-span-edited" : "",
                    isSel ? "ffpdf-span-sel" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={cls}
                      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
                      aria-label={
                        al?.kind === "edit"
                          ? `Edit text: ${item.str.slice(0, 60)}`
                          : `Locked text: ${item.str.slice(0, 60)}`
                      }
                      aria-pressed={isSel}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItem(idx);
                        setStatus(null);
                      }}
                    />
                  );
                })}
              {markerPt && (
                <div className="ffpdf-marker" style={{ left: markerPt.x, top: markerPt.y }} aria-hidden>
                  Aa
                </div>
              )}
            </div>
            {!view && <p className="ffpdf-hint" role="status">{rendering || docReady ? "Rendering page…" : "Loading document…"}</p>}
          </div>
          <p className="ffpdf-hint">
            Outlines follow the original layout so you can click the same text after editing; the page preview always shows your
            edits exactly as they will export.
          </p>
        </div>

        {/* properties */}
        <aside aria-label="Editing properties" style={{ minWidth: 0 }}>
          {panelError && (
            <p role="alert" className="ffpdf-notice" style={{ borderColor: "#f3c2bb", background: "#fdf0ee", color: "#8f1d1d" }}>
              {panelError}
            </p>
          )}
          {status && (
            <p role="status" className="ffpdf-hint" style={{ color: "#0b6e4c", fontWeight: 600, marginTop: 0 }}>
              {status}
            </p>
          )}

          {selEdit ? (
            <div>
              <Field
                label="Text"
                hint={
                  existingEdit && existingEdit.newText !== selEdit.expectedText
                    ? `Original: “${selEdit.expectedText}”`
                    : selEdit.substring
                      ? "This is one fragment of a larger text element — only this fragment changes."
                      : "Replaces the selected text in the file itself."
                }
              >
                <textarea
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  rows={3}
                  maxLength={5000}
                  style={{ ...inputStyle, resize: "vertical" }}
                  aria-label="Replacement text"
                />
                <p className="ffpdf-hint" style={{ marginTop: 6 }}>
                  {selRun?.font?.baseFont ? `${selRun.font.baseFont.replace(/^.+?\+/, "")} · ` : ""}
                  {Math.round(selEdit.fontSize * 2) / 2}pt
                  {existingEdit ? " · edited" : ""}
                </p>
              </Field>
              <Field
                label="Font size (pt)"
                hint={
                  selEdit.canChangeSize
                    ? undefined
                    : "Locked for this text — it shares one font-size setting with neighbouring text, so changing it would resize them too."
                }
              >
                <input
                  type="number"
                  min={4}
                  max={200}
                  step={0.5}
                  value={draftSize}
                  disabled={!selEdit.canChangeSize}
                  onChange={(e) => setDraftSize(e.target.value)}
                  style={inputStyle}
                  aria-label="Font size in points"
                />
              </Field>
              <Field label="Colour" hint={selEdit.canChangeColor ? undefined : "Locked for this text — its colour comes from complex paint operators."}>
                <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, fontWeight: 600 }}>
                  <input
                    type="color"
                    value={draftColor}
                    disabled={!selEdit.canChangeColor}
                    onChange={(e) => setDraftColor(e.target.value)}
                    aria-label="Text colour"
                    style={{ width: 44, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "none", padding: 2 }}
                  />
                  {draftColor}
                </label>
              </Field>
              <Field label="Font family" hint="Used only if the original font can't hold your new text — then a built-in font is set at the same position and the result tells you.">
                <select
                  value={draftFamily}
                  onChange={(e) => setDraftFamily(e.target.value as StandardFamily)}
                  style={inputStyle}
                  aria-label="Substitute font family"
                >
                  {FAMILIES.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                <div style={{ display: "flex", gap: 18, marginTop: 10 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}>
                    <input type="checkbox" checked={draftBold} onChange={(e) => setDraftBold(e.target.checked)} /> Bold
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}>
                    <input type="checkbox" checked={draftItalic} onChange={(e) => setDraftItalic(e.target.checked)} /> Italic
                  </label>
                </div>
              </Field>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-blue" style={{ padding: "11px 18px", fontSize: 13.5 }} disabled={busy} onClick={() => void applyDraft()}>
                  Apply changes
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "11px 16px", fontSize: 13.5, color: "#b3261e" }} disabled={busy} onClick={() => void deleteDraft()}>
                  <Trash2 size={14} aria-hidden /> Delete text
                </button>
              </div>
            </div>
          ) : selAlignment?.kind === "locked" ? (
            <div className="ffpdf-notice" role="note" style={{ marginTop: 0 }}>
              <strong>This text is locked.</strong>{" "}
              {selAlignment.reason === "partial-run"
                ? "It is one fragment of a larger text element that can't be split reliably, so it can't be edited on its own."
                : "It couldn't be matched safely to the PDF's text operators (complex layout or unusual font encoding), so editing it could corrupt the page. It has been left exactly as-is."}
            </div>
          ) : (
            <div className="ffpdf-notice" role="note" style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--ink-2)" }}>
              Click any <strong>solid-outlined</strong> text on the page to edit it.
              {pageReady && (
                <>
                  {" "}This page has <strong>{editableCount}</strong> editable span{editableCount === 1 ? "" : "s"}
                  {hasLockedText ? " plus some locked text (dashed outlines)" : ""}.
                </>
              )}
            </div>
          )}

          {pendingInsert ? (
            <div style={{ borderTop: "1px solid var(--line)", marginTop: 6, paddingTop: 2 }}>
              <Field label="New text" hint={`Placed at (${Math.round(pendingInsert.x)}, ${Math.round(pendingInsert.y)})pt on page ${pageIndex + 1}.`}>
                <input
                  autoFocus
                  value={insText}
                  onChange={(e) => setInsText(e.target.value)}
                  style={inputStyle}
                  aria-label="New text to add"
                  maxLength={500}
                  placeholder="Type the new text…"
                />
              </Field>
              <Field label="Font size (pt)">
                <input type="number" min={4} max={200} step={0.5} value={insSize} onChange={(e) => setInsSize(e.target.value)} style={inputStyle} aria-label="New text size" />
              </Field>
              <Field label="Colour & font">
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    type="color"
                    value={insColor}
                    onChange={(e) => setInsColor(e.target.value)}
                    aria-label="New text colour"
                    style={{ width: 44, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "none", padding: 2, flex: "none" }}
                  />
                  <select
                    value={insFamily}
                    onChange={(e) => setInsFamily(e.target.value as StandardFamily)}
                    style={{ ...inputStyle, width: "auto", flex: 1, minWidth: 130 }}
                    aria-label="New text font family"
                  >
                    {FAMILIES.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "flex", gap: 18, marginTop: 10 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}>
                    <input type="checkbox" checked={insBold} onChange={(e) => setInsBold(e.target.checked)} /> Bold
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}>
                    <input type="checkbox" checked={insItalic} onChange={(e) => setInsItalic(e.target.checked)} /> Italic
                  </label>
                </div>
              </Field>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-blue" style={{ padding: "11px 18px", fontSize: 13.5 }} disabled={busy || !insText.trim()} onClick={() => void addInsertion()}>
                  Add text
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={toolBtn}
                  onClick={() => {
                    setPendingInsert(null);
                    setInsText("");
                  }}
                >
                  <X size={14} aria-hidden /> Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="ffpdf-hint" style={{ marginTop: 14 }}>
              Tip: “Add text” (top right of the page) places brand-new text anywhere — headings, stamps, corrections in margins.
            </p>
          )}

          {insertions.length > 0 && (
            <Field label="Added text">
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
                {insertions.map((ins) => (
                  <li key={ins.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, border: "1px solid var(--line)", borderRadius: 10, padding: "7px 10px", background: "var(--surface)" }}>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      Page {ins.pageIndex + 1} · “{ins.text}”
                    </span>
                    <button type="button" aria-label={`Remove added text: ${ins.text.slice(0, 40)}`} disabled={busy} onClick={() => void deleteInsertion(ins.id)} style={{ color: "#b3261e", display: "inline-flex", padding: 4 }}>
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </Field>
          )}

          <Field label="Save" hint="Your page-order edits are applied after the text changes. The exported file is re-opened and verified (page count, sizes, edited text) before it downloads.">
            <button type="button" className="btn btn-blue" style={{ width: "100%", padding: "14px 22px" }} disabled={!canExport || busy} onClick={exportNow}>
              <Download size={15} aria-hidden /> Save edited text &amp; download
            </button>
            {!canExport && <p className="ffpdf-hint">Make or add a text change first.</p>}
            <p className="ffpdf-hint">
              {edits.length} edit{edits.length === 1 ? "" : "s"} · {insertions.length} added · {undoStack.length} undo step{undoStack.length === 1 ? "" : "s"} available
            </p>
          </Field>

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 2 }}>
            <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--muted)", margin: "0 0 8px" }}>
              Honest limits
            </p>
            <ul className="ffpdf-hint" style={{ listStyle: "disc", paddingLeft: 18, margin: 0, display: "grid", gap: 5 }}>
              <li>Edits rewrite the PDF&apos;s text operators — the old wording is removed from the file, never painted over.</li>
              <li>If a font can&apos;t hold your new text, a built-in substitute (Helvetica / Times / Courier) is set at the same position — the panel tells you when that happens.</li>
              <li>Characters outside the basic Latin set (emoji, CJK, …) can&apos;t be embedded with these fonts and will be refused with an explanation.</li>
              <li>Lettering drawn as outlines or shapes, and text inside images/scans, stays locked — scans go through PDF OCR instead.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
