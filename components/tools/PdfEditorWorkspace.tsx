"use client";
/** Advanced PDF editor: page reorder/rotate/duplicate/delete, extract
 *  selected pages, split to separate PDFs, text/image watermarks, page
 *  numbers, and metadata editing — all composed through the verified
 *  page plan (sequence edits apply first, then the chosen finishing op).
 *  Encryption note is stated plainly: pdf-lib cannot open, add, or
 *  remove passwords. */
import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, Copy, Download, LockOpen, RotateCw, Trash2 } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { Segmented, Field, inputStyle } from "./controls";
import { ErrorBanner, SURFACE_CARD, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import { validatePdfFile } from "@/lib/pdf/pdf-validation";
import { extractPages, extractSeparatePdfs } from "@/lib/pdf/pdf-splitter";
import {
  applyImageWatermark,
  applyPageNumbers,
  applyPdfMetadata,
  applyTextWatermark,
  buildEditedPdf,
  listPdfPages,
  readPdfMetadata,
  type Anchor,
  type PageNumberAnchor,
  type PagePlanEntry,
  type PdfPageInfo,
} from "@/lib/pdf/page-editor";
import { createZip, ZipError } from "@/lib/archive/zip";
import { downloadBlob } from "@/lib/image/image-download";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";
import PdfTextEditor from "./PdfTextEditor";

type Tab = "pages" | "watermark" | "numbers" | "metadata" | "text";

const ANCHORS: Anchor[] = ["top-left", "top-center", "top-right", "middle-left", "center", "middle-right", "bottom-left", "bottom-center", "bottom-right"];
const NUMBER_ANCHORS: PageNumberAnchor[] = ANCHORS.filter((a) => a !== "center") as PageNumberAnchor[];

function anchorPreviewStyle(anchor: Anchor): React.CSSProperties {
  const left = anchor.includes("left") ? "4%" : anchor.includes("right") ? "96%" : "50%";
  const top = anchor.startsWith("top") ? "5%" : anchor.startsWith("bottom") ? "95%" : "50%";
  const tx = anchor.includes("left") ? "0%" : anchor.includes("right") ? "-100%" : "-50%";
  const ty = anchor.startsWith("top") ? "0%" : anchor.startsWith("bottom") ? "-100%" : "-50%";
  return { left, top, transform: `translate(${tx}, ${ty}) rotate(var(--wm-rot, 0deg))` };
}

export default function PdfEditorWorkspace({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();

  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PdfPageInfo[]>([]);
  const [sequence, setSequence] = useState<PagePlanEntry[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [tab, setTab] = useState<Tab>("pages");
  const [zoneKey, setZoneKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // watermark state
  const [wmMode, setWmMode] = useState<"text" | "image">("text");
  const [wmText, setWmText] = useState("DRAFT");
  const [wmImage, setWmImage] = useState<File | null>(null);
  const [wmFontSize, setWmFontSize] = useState(48);
  const [wmColor, setWmColor] = useState("#245bff");
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmRotation, setWmRotation] = useState(35);
  const [wmAnchor, setWmAnchor] = useState<Anchor>("center");
  const [wmScope, setWmScope] = useState<"all" | "selected">("all");

  // page-number state
  const [numTemplate, setNumTemplate] = useState("{n} / {total}");
  const [numAnchor, setNumAnchor] = useState<PageNumberAnchor>("bottom-center");
  const [numSize, setNumSize] = useState(11);
  const [numColor, setNumColor] = useState("#111318");
  const [numStart, setNumStart] = useState("1");

  // metadata form
  const [meta, setMeta] = useState({ title: "", author: "", subject: "", keywords: "", creator: "", producer: "", creationDate: "", modificationDate: "" });

  const validate = useCallback(async (f: File) => {
    const r = await validatePdfFile(f);
    return r.ok ? null : r.error;
  }, []);

  const onFiles = async (picked: PickedFile[]) => {
    const f = picked[picked.length - 1]?.file;
    if (!f) return;
    setError(null);
    setDone(null);
    setBusy("Reading pages…");
    try {
      const list = await listPdfPages(f);
      const md = await readPdfMetadata(f);
      setFile(f);
      setPages(list);
      setSequence(list.map((p) => ({ srcIndex: p.index, rotateDeg: 0 })));
      setSelected(new Set());
      setMeta({
        title: md.title, author: md.author, subject: md.subject, keywords: md.keywords,
        creator: md.creator, producer: md.producer,
        creationDate: md.creationDate ? md.creationDate.slice(0, 16) : "",
        modificationDate: md.modificationDate ? md.modificationDate.slice(0, 16) : "",
      });
    } catch (err) {
      setFile(null);
      setPages([]);
      setSequence([]);
      setError(err instanceof Error ? err.message : "That PDF could not be opened. Encrypted or corrupt files are rejected.");
    } finally {
      setBusy(null);
    }
  };

  const reset = () => {
    setFile(null);
    setPages([]);
    setSequence([]);
    setSelected(new Set());
    setError(null);
    setDone(null);
    setZoneKey((k) => k + 1);
  };

  const isIdentity = sequence.length === pages.length && sequence.every((e, i) => e.srcIndex === i && e.rotateDeg === 0);

  const withSequence = async (): Promise<File> => {
    if (!file) throw new Error("Load a PDF first.");
    if (isIdentity) return file;
    const out = await buildEditedPdf(file, sequence);
    return new File([await out.blob.arrayBuffer()], file.name, { type: "application/pdf" });
  };

  /** Text-tab composition: text-edited bytes → page plan → File (identity-safe). */
  const composeEditedBytes = async (bytes: Uint8Array): Promise<File> => {
    const src = new File([bytes.slice().buffer as ArrayBuffer], file?.name ?? "document.pdf", { type: "application/pdf" });
    if (isIdentity) return src;
    const out = await buildEditedPdf(src, sequence);
    return new File([await out.blob.arrayBuffer()], src.name, { type: "application/pdf" });
  };

  /** Shared gated export runner: quote → work → settle/refund → download → history. */
  const runExport = async (label: string, work: () => Promise<{ filename: string; blob: Blob; size: number; pages: number }>, outputCount = 1) => {
    if (!file || busy) return;
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: file.size,
      pdfPages: sequence.length,
      outputCount,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      return;
    }
    setBusy(label);
    setError(null);
    setDone(null);
    try {
      const out = await work();
      downloadBlob(out.blob, out.filename);
      void creditSession.settle();
      recordHistory({
        tool_type: tool.slug,
        original_filename: file.name,
        output_filename: out.filename,
        input_format: "pdf",
        output_format: "pdf",
        file_size_before: file.size,
        file_size_after: out.size,
      });
      setDone(`${out.filename} downloaded (${out.pages} page${out.pages === 1 ? "" : "s"}, ${formatBytes(out.size)}).`);
    } catch (err) {
      void creditSession.refund();
      setError(err instanceof Error ? err.message : "Export failed. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  // ---- page plan mutations ----
  const move = (pos: number, dir: -1 | 1) => {
    setSequence((prev) => {
      const next = [...prev];
      const to = pos + dir;
      if (to < 0 || to >= next.length) return prev;
      [next[pos], next[to]] = [next[to], next[pos]];
      return next;
    });
  };
  const rotateAt = (pos: number) => setSequence((prev) => prev.map((e, i) => (i === pos ? { ...e, rotateDeg: (e.rotateDeg + 90) % 360 } : e)));
  const duplicateAt = (pos: number) =>
    setSequence((prev) => {
      const next = [...prev];
      next.splice(pos + 1, 0, { ...next[pos] });
      return next;
    });
  const deleteAt = (pos: number) => setSequence((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== pos)));
  const toggleSelect = (srcIndex: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(srcIndex)) next.delete(srcIndex);
      else next.add(srcIndex);
      return next;
    });

  const selectedPositions = sequence.map((e, i) => ({ pos: i + 1, src: e.srcIndex })).filter((x) => selected.has(x.src)).map((x) => x.pos);

  const rangesFromPositions = (positions: number[]): Array<[number, number]> => {
    if (!positions.length) return [];
    const sorted = [...positions].sort((a, b) => a - b);
    const ranges: Array<[number, number]> = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (const p of sorted.slice(1)) {
      if (p === prev + 1) prev = p;
      else {
        ranges.push([start, prev]);
        start = p;
        prev = p;
      }
    }
    ranges.push([start, prev]);
    return ranges;
  };

  const scopePages = (): number[] | undefined => {
    if (wmScope === "all") return undefined;
    return selectedPositions.length ? selectedPositions : undefined;
  };

  const firstPage = pages[0];
  const anchorBtn = (active: boolean): React.CSSProperties => ({
    padding: "7px 11px", borderRadius: 9, fontSize: 12, fontWeight: 650, cursor: "pointer",
    border: `1px solid ${active ? "var(--ink)" : "var(--line-2)"}`,
    background: active ? "var(--ink)" : "var(--surface)", color: active ? "#fff" : "var(--ink-2)",
  });

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker="Reorder · rotate · watermark · number · metadata — composed in one export, processed locally" />

      <p style={{ display: "flex", gap: 9, alignItems: "flex-start", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: 14, padding: "12px 15px", fontSize: 13.5, lineHeight: 1.6, marginTop: 22 }}>
        <LockOpen size={16} style={{ flex: "none", marginTop: 2 }} aria-hidden />
        <span>
          <strong>About passwords:</strong> FileFlow’s browser PDF engine cannot open, add, or remove
          encryption — password-protected PDFs are rejected with an explanation. Nothing here fakes a lock.
          Your files never leave this device.
        </span>
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 22, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD}>
          <UploadZone key={zoneKey} accept="application/pdf" hint="Drop one PDF to edit its pages, stamps and metadata." multiple={false} disabled={!!busy} onFiles={(p) => void onFiles(p)} validateFile={validate} onError={setError} />
          {busy && <p role="status" style={{ fontSize: 13.5, color: "var(--muted)", margin: "14px 0 0" }}>{busy}…</p>}
          {file && (
            <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 13, fontWeight: 650 }}>{file.name}</span>
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{formatBytes(file.size)} · {pages.length} pages</span>
              <button type="button" className="btn btn-ghost" style={{ padding: "7px 13px", fontSize: 12.5, marginLeft: "auto" }} disabled={!!busy} onClick={reset}>
                Start over
              </button>
            </div>
          )}

          {file && (
            <div style={{ marginTop: 18 }}>
              <Segmented label="Editor section" options={["Pages", "Text", "Watermark", "Page numbers", "Metadata"]} value={tab === "pages" ? "Pages" : tab === "text" ? "Text" : tab === "watermark" ? "Watermark" : tab === "numbers" ? "Page numbers" : "Metadata"} onChange={(v) => setTab(v === "Pages" ? "pages" : v === "Text" ? "text" : v === "Watermark" ? "watermark" : v === "Page numbers" ? "numbers" : "metadata")} />
            </div>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={tab === "text" && file ? { ...SURFACE_CARD, gridColumn: "1 / -1" } : SURFACE_CARD} aria-label="PDF editor">
          {!file ? (
            <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>
              Load a PDF to see its pages. The <strong>Pages</strong> tab reorders, rotates, duplicates and deletes pages and extracts selections;
              <strong> Watermark</strong> and <strong>Page numbers</strong> stamp finished pages; <strong>Metadata</strong> edits document properties; <strong>Text</strong> rewrites the words inside your pages.
              Page edits compose underneath every export, so one download contains everything.
            </p>
          ) : tab === "pages" ? (
            <div>
              <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Pages — final order</p>
              <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.55 }}>
                Exports use this exact order. Tick pages to extract them, or to limit a watermark to selected pages.
              </p>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
                {sequence.map((entry, pos) => {
                  const info = pages[entry.srcIndex];
                  const rot = (((info?.rotation ?? 0) + entry.rotateDeg) % 360 + 360) % 360;
                  return (
                    <li key={pos} style={{ display: "flex", gap: 8, alignItems: "center", padding: "9px 11px", borderRadius: 12, border: "1px solid var(--line)", background: "var(--bg)" }}>
                      <input type="checkbox" checked={selected.has(entry.srcIndex)} onChange={() => toggleSelect(entry.srcIndex)} aria-label={`Select source page ${entry.srcIndex + 1}`} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                        <strong>Page {pos + 1}</strong>
                        <span style={{ color: "var(--muted)" }}> · source {entry.srcIndex + 1} · {info ? `${info.width}×${info.height}pt` : ""}{rot ? ` · ⟳${rot}°` : ""}</span>
                      </span>
                      <button type="button" aria-label={`Move page ${pos + 1} up`} disabled={pos === 0 || !!busy} onClick={() => move(pos, -1)} style={iconBtn}><ArrowUp size={15} /></button>
                      <button type="button" aria-label={`Move page ${pos + 1} down`} disabled={pos === sequence.length - 1 || !!busy} onClick={() => move(pos, 1)} style={iconBtn}><ArrowDown size={15} /></button>
                      <button type="button" aria-label={`Rotate page ${pos + 1} by 90 degrees`} disabled={!!busy} onClick={() => rotateAt(pos)} style={iconBtn}><RotateCw size={15} /></button>
                      <button type="button" aria-label={`Duplicate page ${pos + 1}`} disabled={!!busy} onClick={() => duplicateAt(pos)} style={iconBtn}><Copy size={15} /></button>
                      <button type="button" aria-label={`Delete page ${pos + 1}`} disabled={sequence.length <= 1 || !!busy} onClick={() => deleteAt(pos)} style={{ ...iconBtn, color: "#b3261e" }}><Trash2 size={15} /></button>
                    </li>
                  );
                })}
              </ul>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 18 }}>
                <button type="button" className="btn btn-blue" style={{ padding: "12px 20px", fontSize: 14 }} disabled={!!busy} onClick={() => void runExport("Building edited PDF…", async () => { const f = await withSequence(); const blob = new Blob([await f.arrayBuffer()], { type: "application/pdf" }); return { filename: f.name.replace(/\.pdf$/i, "") + "-edited.pdf", blob, size: blob.size, pages: sequence.length }; })}>
                  <Download size={15} aria-hidden /> Export edited PDF
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "12px 18px", fontSize: 14 }} disabled={!!busy || !selectedPositions.length} onClick={() => void runExport("Extracting pages…", async () => { const f = await withSequence(); const out = await extractPages(f, selectedPositions, rangesFromPositions(selectedPositions)); return { filename: out.filename, blob: out.blob, size: out.size, pages: out.pageCount }; })}>
                  Extract selected ({selectedPositions.length})
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "12px 18px", fontSize: 14 }} disabled={!!busy || !selectedPositions.length} onClick={() => void runExport("Splitting pages…", async () => {
                  const f = await withSequence();
                  const parts = await extractSeparatePdfs(f, selectedPositions);
                  const entries = await Promise.all(parts.map(async (p) => ({ name: p.filename, data: new Uint8Array(await p.blob.arrayBuffer()) })));
                  const zipped = createZip(entries);
                  const blob = new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" });
                  return { filename: "split-pages.zip", blob, size: blob.size, pages: parts.length };
                }, Math.max(1, selectedPositions.length))}>
                  Split selected → ZIP
                </button>
              </div>
              {!isIdentity && <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "10px 0 0" }}>Page edits above are included in every export from this editor.</p>}
            </div>
          ) : tab === "watermark" ? (
            <div>
              <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Watermark</p>
              <Field label="Type" hint="Stamps the exported (page-edited) PDF. Placement preview is proportional — the export is exact.">
                <Segmented label="Watermark type" options={["Text", "Image logo"]} value={wmMode === "text" ? "Text" : "Image logo"} onChange={(v) => setWmMode(v === "Text" ? "text" : "image")} />
              </Field>
              {wmMode === "text" ? (
                <>
                  <Field label="Watermark text">
                    <input value={wmText} onChange={(e) => setWmText(e.target.value)} style={inputStyle} aria-label="Watermark text" maxLength={120} />
                  </Field>
                  <Field label={`Font size — ${wmFontSize}pt`}>
                    <input type="range" min={8} max={120} value={wmFontSize} onChange={(e) => setWmFontSize(Number(e.target.value))} aria-label="Watermark font size" style={{ width: "100%", accentColor: "var(--blue)" }} />
                  </Field>
                </>
              ) : (
                <Field label="Logo image (PNG or JPG)">
                  <input type="file" accept="image/png,image/jpeg" aria-label="Watermark logo image" onChange={(e) => setWmImage(e.target.files?.[0] ?? null)} style={{ fontSize: 13.5 }} />
                  {wmImage && <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "6px 0 0" }}>{wmImage.name}</p>}
                </Field>
              )}
              <Field label={`Opacity — ${Math.round(wmOpacity * 100)}%`}>
                <input type="range" min={5} max={100} value={Math.round(wmOpacity * 100)} onChange={(e) => setWmOpacity(Number(e.target.value) / 100)} aria-label="Watermark opacity" style={{ width: "100%", accentColor: "var(--blue)" }} />
              </Field>
              <Field label={`Rotation — ${wmRotation}°`}>
                <input type="range" min={-90} max={90} value={wmRotation} onChange={(e) => setWmRotation(Number(e.target.value))} aria-label="Watermark rotation" style={{ width: "100%", accentColor: "var(--blue)" }} />
              </Field>
              <Field label="Colour">
                <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, fontWeight: 600 }}>
                  <input type="color" value={wmColor} onChange={(e) => setWmColor(e.target.value)} aria-label="Watermark colour" style={{ width: 44, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "none", padding: 2 }} />
                  {wmColor}
                </label>
              </Field>
              <Field label="Position">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, auto)", gap: 6, justifyContent: "start" }} role="group" aria-label="Watermark position">
                  {ANCHORS.map((a) => (
                    <button key={a} type="button" aria-pressed={wmAnchor === a} onClick={() => setWmAnchor(a)} style={anchorBtn(wmAnchor === a)}>{a}</button>
                  ))}
                </div>
              </Field>
              <Field label="Pages" hint={wmScope === "selected" && !selectedPositions.length ? "No pages are ticked on the Pages tab — all pages will be stamped." : undefined}>
                <Segmented label="Watermark pages" options={["All pages", "Selected pages"]} value={wmScope === "all" ? "All pages" : "Selected pages"} onChange={(v) => setWmScope(v === "All pages" ? "all" : "selected")} />
              </Field>

              {firstPage && (
                <div aria-hidden style={{ position: "relative", width: "100%", maxWidth: 420, aspectRatio: `${firstPage.width} / ${firstPage.height}`, border: "1px solid var(--line-2)", borderRadius: 10, background: "#fff", margin: "4px 0 16px", overflow: "hidden" }}>
                  <div style={{ ...anchorPreviewStyle(wmAnchor), ["--wm-rot" as string]: `${wmRotation}deg`, position: "absolute", opacity: wmOpacity, color: wmColor, fontWeight: 700, fontSize: Math.max(12, wmFontSize / 4), whiteSpace: "nowrap", pointerEvents: "none" }}>
                    {wmMode === "text" ? wmText || "Watermark" : wmImage ? wmImage.name : "Logo"}
                  </div>
                </div>
              )}

              <button type="button" className="btn btn-blue" style={{ width: "100%", padding: "15px 24px" }} disabled={!!busy || (wmMode === "text" && !wmText.trim()) || (wmMode === "image" && !wmImage)} onClick={() => void runExport("Stamping watermark…", async () => {
                const f = await withSequence();
                if (wmMode === "text") {
                  const out = await applyTextWatermark(f, { text: wmText, fontSize: wmFontSize, colorHex: wmColor, opacity: wmOpacity, rotationDeg: wmRotation, anchor: wmAnchor, pages: scopePages() });
                  return { filename: out.filename, blob: out.blob, size: out.size, pages: out.pageCount };
                }
                const bytes = new Uint8Array(await wmImage!.arrayBuffer());
                const out = await applyImageWatermark(f, bytes, { widthPt: null, opacity: wmOpacity, rotationDeg: wmRotation, anchor: wmAnchor, pages: scopePages() });
                return { filename: out.filename, blob: out.blob, size: out.size, pages: out.pageCount };
              })}>
                <Download size={15} aria-hidden /> Apply watermark & download
              </button>
            </div>
          ) : tab === "numbers" ? (
            <div>
              <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Page numbers</p>
              <Field label="Format" hint="Tokens: {n} = page number, {total} = total pages in the exported PDF.">
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                  {["{n}", "{n} / {total}", "Page {n} of {total}"].map((t) => (
                    <button key={t} type="button" onClick={() => setNumTemplate(t)} style={anchorBtn(numTemplate === t)}>{t}</button>
                  ))}
                </div>
                <input value={numTemplate} onChange={(e) => setNumTemplate(e.target.value)} style={inputStyle} aria-label="Page number format" maxLength={80} />
              </Field>
              <Field label="Position">
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="Page number position">
                  {NUMBER_ANCHORS.map((a) => (
                    <button key={a} type="button" aria-pressed={numAnchor === a} onClick={() => setNumAnchor(a)} style={anchorBtn(numAnchor === a)}>{a}</button>
                  ))}
                </div>
              </Field>
              <Field label={`Font size — ${numSize}pt`}>
                <input type="range" min={7} max={28} value={numSize} onChange={(e) => setNumSize(Number(e.target.value))} aria-label="Page number font size" style={{ width: "100%", accentColor: "var(--blue)" }} />
              </Field>
              <Field label="Colour & first number">
                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
                    <input type="color" value={numColor} onChange={(e) => setNumColor(e.target.value)} aria-label="Page number colour" style={{ width: 44, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "none", padding: 2 }} />
                    {numColor}
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
                    Start at
                    <input value={numStart} onChange={(e) => setNumStart(e.target.value)} inputMode="numeric" aria-label="Starting page number" style={{ ...inputStyle, width: 84 }} />
                  </label>
                </div>
              </Field>
              <button type="button" className="btn btn-blue" style={{ width: "100%", padding: "15px 24px" }} disabled={!!busy || !numTemplate.includes("{n}")} onClick={() => void runExport("Adding page numbers…", async () => {
                const f = await withSequence();
                const out = await applyPageNumbers(f, { template: numTemplate, anchor: numAnchor, fontSize: numSize, colorHex: numColor, startAt: Number(numStart) || 1 });
                return { filename: out.filename, blob: out.blob, size: out.size, pages: out.pageCount };
              })}>
                <Download size={15} aria-hidden /> Add page numbers & download
              </button>
            </div>
          ) : tab === "metadata" ? (
            <div>
              <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Document metadata</p>
              <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 8px", lineHeight: 1.55 }}>
                Current values are pre-filled from the file. Blank dates leave them unchanged; clear a text field to remove that value.
              </p>
              {([
                ["title", "Title"], ["author", "Author"], ["subject", "Subject"], ["keywords", "Keywords (comma-separated)"], ["creator", "Creator"], ["producer", "Producer"],
              ] as const).map(([key, label]) => (
                <Field key={key} label={label}>
                  <input value={meta[key]} onChange={(e) => setMeta((m) => ({ ...m, [key]: e.target.value }))} style={inputStyle} aria-label={label} maxLength={key === "subject" ? 1000 : 500} />
                </Field>
              ))}
              <Field label="Creation date">
                <input type="datetime-local" value={meta.creationDate} onChange={(e) => setMeta((m) => ({ ...m, creationDate: e.target.value }))} style={inputStyle} aria-label="Creation date" />
              </Field>
              <Field label="Modification date">
                <input type="datetime-local" value={meta.modificationDate} onChange={(e) => setMeta((m) => ({ ...m, modificationDate: e.target.value }))} style={inputStyle} aria-label="Modification date" />
              </Field>
              <button type="button" className="btn btn-blue" style={{ width: "100%", padding: "15px 24px" }} disabled={!!busy} onClick={() => void runExport("Writing metadata…", async () => {
                const f = await withSequence();
                const out = await applyPdfMetadata(f, {
                  title: meta.title, author: meta.author, subject: meta.subject,
                  keywords: meta.keywords.split(",").map((k) => k.trim()).filter(Boolean),
                  creator: meta.creator, producer: meta.producer,
                  creationDate: meta.creationDate || undefined,
                  modificationDate: meta.modificationDate || undefined,
                });
                return { filename: out.filename, blob: out.blob, size: out.size, pages: out.pageCount };
              })}>
                <Download size={15} aria-hidden /> Save metadata & download
              </button>
            </div>
          ) : (
            <PdfTextEditor
              key={`${file.name}|${file.size}|${file.lastModified}`}
              file={file}
              compose={composeEditedBytes}
              onExport={(label, work) => void runExport(label, work)}
              busy={!!busy}
            />
          )}

          {done && (
            <p role="status" style={{ fontSize: 13.5, color: "#0b6e4c", fontWeight: 600, margin: "16px 0 0" }}>
              {done}
            </p>
          )}
        </motion.section>
      </div>

      <ErrorBanner message={error} />
    </main>
  );
}

const iconBtn: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  width: 32, height: 32, borderRadius: 10, flexShrink: 0,
  border: "1px solid var(--line-2)", background: "var(--surface)", color: "var(--ink-2)", cursor: "pointer",
};
