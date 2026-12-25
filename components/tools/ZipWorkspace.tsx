"use client";
/** ZIP Creator (files + folders, structure preserved, streamed progress)
 *  and ZIP Extractor (contents listing, per-file selection, safety audit
 *  before any decompression). Both powered by lib/archive/zip. */
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Download, FolderOpen, Loader2, Package, ShieldCheck } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { Field, inputStyle } from "./controls";
import { ErrorBanner, SURFACE_CARD, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import {
  MAX_ZIP_ENTRIES,
  createZip,
  extractZipEntries,
  inspectZip,
  ZipError,
  type ZipInspection,
} from "@/lib/archive/zip";
import { downloadBlob } from "@/lib/image/image-download";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";

interface PendingEntry {
  id: string;
  name: string;
  size: number;
  file: File;
}

let seq = 0;
function toPending(files: FileList | File[]): PendingEntry[] {
  return Array.from(files).map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    return { id: `zip-${++seq}`, name: rel && rel.length ? rel : file.name, size: file.size, file };
  });
}

function Creator({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const [entries, setEntries] = useState<PendingEntry[]>([]);
  const [archiveName, setArchiveName] = useState("fileflow-archive");
  const [zoneKey, setZoneKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ size: number; filename: string } | null>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const removedZoneIds = useRef<Set<string>>(new Set());
  const onFiles = useCallback((picked: PickedFile[]) => {
    setEntries((prev) => {
      // Zone files are rebuilt from the zone's own list (minus any the user
      // removed here); folder entries added separately are preserved.
      const fromZone: PendingEntry[] = picked.flatMap((p) =>
        p.file && !removedZoneIds.current.has(p.id) ? [{ id: `zone-${p.id}`, name: p.name, size: p.size, file: p.file }] : []
      );
      const folders = prev.filter((e) => !e.id.startsWith("zone-"));
      return [...folders, ...fromZone];
    });
    setResult(null);
  }, []);

  const totalBytes = entries.reduce((a, e) => a + e.size, 0);

  const create = async () => {
    if (!entries.length || busy) return;
    if (entries.length > MAX_ZIP_ENTRIES) {
      setError(`A single archive can contain at most ${MAX_ZIP_ENTRIES} files.`);
      return;
    }
    const name = archiveName.trim().replace(/[\\/:*?"<>|]/g, "-") || "fileflow-archive";
    const filename = name.toLowerCase().endsWith(".zip") ? name : `${name}.zip`;

    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: entries.length,
      totalBytes,
      outputCount: 1,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      return;
    }
    setError(null);
    setResult(null);
    try {
      const inputs = await Promise.all(entries.map(async (e) => ({ name: e.name, data: new Uint8Array(await e.file.arrayBuffer()) })));
      const bytes = createZip(inputs, (p) => setBusy(`Compressing ${p.filesDone} of ${p.totalFiles}…`));
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" });
      downloadBlob(blob, filename);
      void creditSession.settle();
      recordHistory({
        tool_type: tool.slug,
        original_filename: `${entries.length} file${entries.length === 1 ? "" : "s"}`,
        output_filename: filename,
        input_format: "files",
        output_format: "zip",
        file_size_before: totalBytes,
        file_size_after: blob.size,
      });
      setResult({ size: blob.size, filename });
    } catch (err) {
      void creditSession.refund();
      setError(err instanceof ZipError ? err.message : "Could not create the archive. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const reset = () => {
    setEntries([]);
    setResult(null);
    setError(null);
    setZoneKey((k) => k + 1);
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker="Any files or folders → one ZIP, compressed locally with progress" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 36, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <div style={SURFACE_CARD}>
            <UploadZone key={zoneKey} hint="Drop files here — any type, any size within browser memory." multiple disabled={!!busy} onFiles={onFiles} onError={setError} />
            <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" className="btn btn-ghost" style={{ padding: "10px 18px", fontSize: 13.5 }} disabled={!!busy} onClick={() => folderRef.current?.click()}>
                <FolderOpen size={15} aria-hidden /> Add a whole folder
              </button>
              <input
                ref={folderRef}
                type="file"
                multiple
                className="sr-only"
                style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
                {...({ webkitdirectory: "" } as Record<string, string>)}
                aria-label="Choose a folder to add"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    const added = toPending(e.target.files);
                    setEntries((prev) => [...prev, ...added]);
                    setResult(null);
                  }
                  e.target.value = "";
                }}
              />
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Folder structure is preserved inside the archive.</span>
            </div>
          </div>

          {entries.length > 0 && (
            <div style={SURFACE_CARD}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <p style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>
                  {entries.length} file{entries.length === 1 ? "" : "s"} · {formatBytes(totalBytes)}
                </p>
                <button type="button" className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }} disabled={!!busy} onClick={reset}>
                  Clear all
                </button>
              </div>
              <ul style={{ listStyle: "none", margin: "14px 0 0", padding: 0, display: "grid", gap: 6, maxHeight: 320, overflowY: "auto" }}>
                {entries.map((e) => (
                  <li key={e.id} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 13, padding: "7px 10px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--bg)" }}>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.name}</span>
                    <span style={{ color: "var(--muted)", flexShrink: 0 }}>{formatBytes(e.size)}</span>
                    <button type="button" aria-label={`Remove ${e.name}`} disabled={!!busy} onClick={() => { if (e.id.startsWith("zone-")) removedZoneIds.current.add(e.id.slice(5)); setEntries((prev) => prev.filter((x) => x.id !== e.id)); }} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)", fontSize: 16, lineHeight: 1, padding: 4 }}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD} aria-label="Archive settings">
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Archive</p>
          <Field label="Archive filename" hint="The .zip extension is added automatically.">
            <input value={archiveName} onChange={(e) => setArchiveName(e.target.value)} style={inputStyle} aria-label="Archive filename" disabled={!!busy} />
          </Field>
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4 }}>
            <button type="button" className="btn btn-blue" style={{ width: "100%", padding: "16px 24px" }} disabled={!entries.length || !!busy} onClick={() => void create()}>
              {busy ? (
                <>
                  <Loader2 size={16} className="auth-spin" aria-hidden /> {busy}
                </>
              ) : entries.length ? (
                <>
                  <Package size={16} aria-hidden /> Create ZIP ({entries.length} files)
                </>
              ) : (
                "Add files first"
              )}
            </button>
            {result && (
              <p role="status" style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, color: "#0b6e4c", fontWeight: 600, margin: "14px 0 0" }}>
                <ShieldCheck size={16} aria-hidden /> {result.filename} downloaded ({formatBytes(result.size)}).
              </p>
            )}
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: "12px 0 0" }}>
              Compressed locally — your files are never uploaded.
            </p>
          </div>
        </motion.section>
      </div>
      <ErrorBanner message={error} />
    </main>
  );
}

function Extractor({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<ZipInspection | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [zoneKey, setZoneKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const onFiles = async (picked: PickedFile[]) => {
    const f = picked[picked.length - 1]?.file;
    if (!f) return;
    setError(null);
    setDoneMsg(null);
    setInspection(null);
    setFile(f);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const insp = inspectZip(bytes);
      setInspection(insp);
      setSelected(new Set(insp.entries.map((e, i) => (e.safeName && !e.encrypted && e.supported && !e.safeName.endsWith("/") ? i : -1)).filter((i) => i >= 0)));
    } catch (err) {
      setError(err instanceof ZipError ? err.message : "That file could not be read as a ZIP archive.");
    }
  };

  const toggle = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const extractableCount = inspection?.entries.filter((e) => e.safeName && !e.encrypted && e.supported && !e.safeName.endsWith("/")).length ?? 0;

  const extract = async () => {
    if (!file || !inspection || busy || selected.size === 0) return;
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: selected.size,
      totalBytes: file.size,
      outputCount: selected.size === 1 ? 1 : 1,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      return;
    }
    setBusy(true);
    setError(null);
    setDoneMsg(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const extracted = extractZipEntries(bytes, selected);
      if (!extracted.length) throw new ZipError("Nothing extractable was selected.");
      let outName: string;
      if (extracted.length === 1) {
        const one = extracted[0];
        const blob = new Blob([one.data.buffer as ArrayBuffer], { type: "application/octet-stream" });
        outName = one.name.split("/").pop() ?? one.name;
        downloadBlob(blob, outName);
      } else {
        const zipped = createZip(extracted.map((e) => ({ name: e.name, data: e.data })));
        const blob = new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" });
        outName = "extracted-files.zip";
        downloadBlob(blob, outName);
      }
      void creditSession.settle();
      recordHistory({
        tool_type: tool.slug,
        original_filename: file.name,
        output_filename: outName,
        input_format: "zip",
        output_format: extracted.length === 1 ? "file" : "zip",
        file_size_before: file.size,
        file_size_after: extracted.reduce((a, e) => a + e.data.length, 0),
      });
      setDoneMsg(`Extracted ${extracted.length} file${extracted.length === 1 ? "" : "s"} — download started.`);
    } catch (err) {
      void creditSession.refund();
      setError(err instanceof ZipError ? err.message : "Extraction failed. The archive may be corrupt.");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setFile(null);
    setInspection(null);
    setSelected(new Set());
    setError(null);
    setDoneMsg(null);
    setZoneKey((k) => k + 1);
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker="Safety-audited before anything is decompressed — traversal and zip bombs refused" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 36, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD}>
          <UploadZone key={zoneKey} accept=".zip,application/zip,application/x-zip-compressed" hint="Drop a .zip archive to inspect its contents." multiple={false} disabled={busy} onFiles={(p) => void onFiles(p)} onError={setError} />
          {file && inspection && (
            <p style={{ display: "flex", gap: 8, fontSize: 13, color: "var(--muted)", margin: "14px 0 0", lineHeight: 1.6 }}>
              <ShieldCheck size={16} style={{ flex: "none", marginTop: 2, color: "var(--blue)" }} aria-hidden />
              <span>
                {inspection.entries.length} entries · {formatBytes(inspection.totalUncompressed)} uncompressed.
                {inspection.blockedCount > 0 ? ` ${inspection.blockedCount} blocked (unsafe path, encrypted, or unsupported method).` : " Safety audit passed."}
              </span>
            </p>
          )}
          {inspection?.hasEncrypted && (
            <p style={{ display: "flex", gap: 8, fontSize: 13, color: "#92400e", margin: "10px 0 0", lineHeight: 1.6 }}>
              <AlertTriangle size={16} style={{ flex: "none", marginTop: 2 }} aria-hidden />
              <span>Encrypted entries are listed but cannot be extracted in the browser.</span>
            </p>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD} aria-label="Archive contents">
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Contents</p>
          {!inspection ? (
            <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>
              Choose a ZIP and every entry will be listed here with its size. Select what you need, then extract — a single file downloads directly,
              several files are re-packed into a fresh ZIP with folders preserved.
            </p>
          ) : (
            <>
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <button type="button" className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }} disabled={busy} onClick={() => setSelected(new Set(inspection.entries.map((e, i) => (e.safeName && !e.encrypted && e.supported && !e.safeName.endsWith("/") ? i : -1)).filter((i) => i >= 0)))}>
                  Select all extractable
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }} disabled={busy} onClick={() => setSelected(new Set())}>
                  Clear
                </button>
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6, maxHeight: 380, overflowY: "auto" }}>
                {inspection.entries.map((e, idx) => {
                  const blocked = !e.safeName || e.encrypted || !e.supported;
                  const reason = !e.safeName ? "unsafe path" : e.encrypted ? "encrypted" : !e.supported ? "unsupported method" : null;
                  return (
                    <li key={idx} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 13, padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line)", background: blocked ? "var(--bg-soft)" : "var(--bg)", opacity: blocked ? 0.65 : 1 }}>
                      <input type="checkbox" checked={selected.has(idx)} disabled={blocked || e.safeName?.endsWith("/")} onChange={() => toggle(idx)} aria-label={`Extract ${e.name}`} />
                      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.name || "(unnamed)"}</span>
                      <span style={{ color: "var(--muted)", flexShrink: 0 }}>{formatBytes(e.uncompressedSize)}</span>
                      {reason && <span style={{ fontSize: 11.5, fontWeight: 700, color: "#92400e", flexShrink: 0 }}>{reason}</span>}
                    </li>
                  );
                })}
              </ul>
              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 20, marginTop: 18 }}>
                <button type="button" className="btn btn-blue" style={{ width: "100%", padding: "15px 24px" }} disabled={busy || selected.size === 0} onClick={() => void extract()}>
                  {busy ? (
                    <>
                      <Loader2 size={16} className="auth-spin" aria-hidden /> Extracting…
                    </>
                  ) : (
                    <>
                      <Download size={16} aria-hidden /> Extract {selected.size} file{selected.size === 1 ? "" : "s"} ({extractableCount} available)
                    </>
                  )}
                </button>
                {doneMsg && (
                  <p role="status" style={{ fontSize: 13.5, color: "#0b6e4c", fontWeight: 600, margin: "12px 0 0" }}>
                    {doneMsg}
                  </p>
                )}
                <button type="button" className="btn btn-ghost" style={{ padding: "9px 16px", fontSize: 13, marginTop: 12 }} disabled={busy} onClick={reset}>
                  Inspect another archive
                </button>
              </div>
            </>
          )}
        </motion.section>
      </div>
      <ErrorBanner message={error} />
    </main>
  );
}

export default function ZipWorkspace({ tool }: { tool: Tool }) {
  return tool.slug === "zip-extractor" ? <Extractor tool={tool} /> : <Creator tool={tool} />;
}
