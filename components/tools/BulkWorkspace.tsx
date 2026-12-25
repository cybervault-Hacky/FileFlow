"use client";
/** Bulk image processing: convert / compress / resize many files in one
 *  run over the existing engines. Sequential processing (stable memory),
 *  per-file status + format override, cancel/retry, individual downloads
 *  and a Download-all ZIP. One server-authoritative credit quote covers
 *  the batch workload. Batch-size limits by plan (membership tier). */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Download, Loader2, Package, RotateCcw, XCircle, X } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { Segmented, Field, inputStyle } from "./controls";
import { ErrorBanner, SURFACE_CARD, ShareResultButton, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import type { OutputFormat, ProcessedImage } from "@/lib/image/types";
import { loadImageInfo, validateImageFile } from "@/lib/image/image-validation";
import { convertImage } from "@/lib/image/image-converter";
import { compressImage } from "@/lib/image/image-compressor";
import { resizeImage } from "@/lib/image/image-resizer";
import { compressToTargetSize } from "@/lib/image/target-compress";
import { createZip, ZipError } from "@/lib/archive/zip";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";
import { useMembership } from "@/components/membership/useMembership";

type Op = "convert" | "compress" | "resize";
type ItemStatus = "queued" | "processing" | "done" | "failed" | "cancelled";

interface BulkItem {
  id: string;
  file: File;
  name: string;
  size: number;
  formatOverride: "" | OutputFormat;
  status: ItemStatus;
  error?: string;
  result?: ProcessedImage;
  targetMet?: boolean;
}

const BATCH_LIMITS: Record<string, number> = { free: 10, pro: 50, team: 100, developer: 100000 };
const FORMAT_LABEL: Record<OutputFormat, string> = { jpeg: "JPG", png: "PNG", webp: "WEBP" };

export default function BulkWorkspace({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const { tier, ready } = useMembership();
  const batchLimit = ready ? (BATCH_LIMITS[tier] ?? 10) : 10;

  const [items, setItems] = useState<BulkItem[]>([]);
  const [zoneKey, setZoneKey] = useState(0);
  const [op, setOp] = useState<Op>("compress");
  const [format, setFormat] = useState<OutputFormat>("jpeg");
  const [quality, setQuality] = useState(75);
  const [useTarget, setUseTarget] = useState(false);
  const [targetKB, setTargetKB] = useState("500");
  const [resizeW, setResizeW] = useState("1920");
  const [resizeH, setResizeH] = useState("1080");
  const [lockRatio, setLockRatio] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const runToken = useRef(0);

  useEffect(() => {
    cancelRef.current = true;
    return () => {
      items.forEach((i) => i.result && URL.revokeObjectURL(i.result.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFiles = useCallback(
    (picked: PickedFile[]) => {
      setItems((prev) => {
        const byId = new Map(prev.map((i) => [i.id, i]));
        const merged: BulkItem[] = [];
        for (const p of picked) {
          if (!p.file) continue;
          const existing = byId.get(p.id);
          merged.push(existing ?? { id: p.id, file: p.file, name: p.name, size: p.size, formatOverride: "", status: "queued" });
        }
        if (merged.length > batchLimit) {
          setError(`Your plan allows up to ${batchLimit} files per batch run — only the first ${batchLimit} were kept. Remove some files or upgrade for larger batches.`);
          return merged.slice(0, batchLimit);
        }
        return merged;
      });
    },
    [batchLimit]
  );

  const validate = useCallback(async (file: File) => {
    const r = await validateImageFile(file);
    return r.ok ? null : r.error;
  }, []);

  const setItem = useCallback((id: string, patch: Partial<BulkItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  const resetAll = useCallback(() => {
    runToken.current++;
    cancelRef.current = true;
    items.forEach((i) => i.result && URL.revokeObjectURL(i.result.url));
    setItems([]);
    setError(null);
    setRunning(false);
    setZoneKey((k) => k + 1);
  }, [items]);

  const targetBytes = (() => {
    const kb = Number(targetKB);
    return Number.isFinite(kb) && kb > 0 ? Math.round(kb * 1024) : 0;
  })();

  const processOne = async (item: BulkItem): Promise<ProcessedImage & { targetMet?: boolean }> => {
    const info = await loadImageInfo(item.file);
    const fmt: OutputFormat = item.formatOverride || format;
    const natural = { width: info.width, height: info.height };
    if (op === "convert") {
      const out = await convertImage(item.file, fmt, natural);
      return { ...out, url: URL.createObjectURL(out.blob) };
    }
    if (op === "resize") {
      let w = Math.max(1, Math.floor(Number(resizeW) || info.width));
      let h = Math.max(1, Math.floor(Number(resizeH) || info.height));
      if (lockRatio) {
        const scale = Math.min(w / info.width, h / info.height);
        w = Math.max(1, Math.round(info.width * scale));
        h = Math.max(1, Math.round(info.height * scale));
      }
      const out = await resizeImage(item.file, { width: w, height: h, format: fmt });
      return { ...out, url: URL.createObjectURL(out.blob) };
    }
    // compress
    if (useTarget && targetBytes > 0 && fmt !== "png") {
      const outcome = await compressToTargetSize(
        async (q) => {
          const out = await compressImage(item.file, { format: fmt, quality: q, natural });
          return { ...out, size: out.size };
        },
        targetBytes
      );
      return { ...outcome.result, url: URL.createObjectURL(outcome.result.blob), targetMet: outcome.achieved };
    }
    const out = await compressImage(item.file, { format: fmt, quality: quality / 100, natural });
    return { ...out, url: URL.createObjectURL(out.blob) };
  };

  const runBatch = async () => {
    if (running || !items.length) return;
    if (op === "compress" && useTarget && !targetBytes) {
      setError("Enter a target size in KB (above 0) — or turn off target-size mode.");
      return;
    }
    const totalBytes = items.reduce((a, i) => a + i.size, 0);
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: items.length,
      totalBytes,
      outputCount: items.length,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      return;
    }
    const token = ++runToken.current;
    cancelRef.current = false;
    setRunning(true);
    setError(null);
    let succeeded = 0;

    for (const item of items) {
      if (cancelRef.current || token !== runToken.current) {
        setItem(item.id, { status: "cancelled" });
        continue;
      }
      setItem(item.id, { status: "processing", error: undefined });
      try {
        const result = await processOne(item);
        if (token !== runToken.current) break;
        succeeded++;
        setItem(item.id, { status: "done", result, targetMet: result.targetMet });
        recordHistory({
          tool_type: tool.slug,
          original_filename: item.name,
          output_filename: result.filename,
          input_format: item.file.type.split("/")[1] ?? null,
          output_format: result.extension || result.format,
          file_size_before: item.size,
          file_size_after: result.size,
        });
      } catch (err) {
        if (token !== runToken.current) break;
        setItem(item.id, { status: "failed", error: err instanceof Error ? err.message : "Processing failed." });
      }
    }

    if (token === runToken.current) {
      if (succeeded > 0) void creditSession.settle();
      else void creditSession.refund();
    } else {
      void creditSession.refund();
    }
    setRunning(false);
  };

  const retryItem = async (item: BulkItem) => {
    if (running) return;
    setItem(item.id, { status: "processing", error: undefined });
    try {
      const result = await processOne(item);
      setItem(item.id, { status: "done", result, targetMet: result.targetMet });
      recordHistory({
        tool_type: tool.slug,
        original_filename: item.name,
        output_filename: result.filename,
        input_format: item.file.type.split("/")[1] ?? null,
        output_format: result.extension || result.format,
        file_size_before: item.size,
        file_size_after: result.size,
      });
    } catch (err) {
      setItem(item.id, { status: "failed", error: err instanceof Error ? err.message : "Processing failed." });
    }
  };

  const downloadAllZip = async () => {
    const done = items.filter((i) => i.status === "done" && i.result);
    if (!done.length || zipBusy) return;
    setZipBusy("Preparing ZIP…");
    setError(null);
    try {
      const entries = await Promise.all(
        done.map(async (i) => ({ name: i.result!.filename, data: new Uint8Array(await i.result!.blob.arrayBuffer()) }))
      );
      const bytes = createZip(entries, (p) => setZipBusy(`Zipping ${p.filesDone} of ${p.totalFiles}…`));
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fileflow-batch.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setError(err instanceof ZipError ? err.message : "Could not build the ZIP. Please try again.");
    } finally {
      setZipBusy(null);
    }
  };

  const doneItems = items.filter((i) => i.status === "done" && i.result);
  const totalOriginal = doneItems.reduce((a, i) => a + i.size, 0);
  const totalFinal = doneItems.reduce((a, i) => a + (i.result?.size ?? 0), 0);
  const doneCount = items.filter((i) => i.status === "done").length;

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker={`Batch convert · compress · resize — up to ${ready ? batchLimit : 10} files per run on your plan`} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 36, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <div style={SURFACE_CARD}>
            <UploadZone
              key={zoneKey}
              accept="image/*,.heic,.avif,.svg"
              hint="Drop images here — JPG, PNG, WebP and more. Batch is processed one file at a time, locally."
              multiple
              disabled={running}
              onFiles={onFiles}
              validateFile={validate}
              onError={setError}
            />
          </div>

          {items.length > 0 && (
            <div style={SURFACE_CARD}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <p style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>
                  {items.length} file{items.length === 1 ? "" : "s"}
                  {doneCount > 0 && <span style={{ color: "var(--muted)", fontWeight: 600 }}> · {doneCount} done</span>}
                </p>
                {!running && (
                  <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}>
                    <RotateCcw size={14} /> Start over
                  </button>
                )}
              </div>

              {running && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ height: 8, borderRadius: 999, background: "var(--blue-soft)", overflow: "hidden" }} aria-hidden>
                    <div style={{ height: "100%", width: `${(doneCount / Math.max(1, items.length)) * 100}%`, background: "var(--blue)", borderRadius: 999, transition: "width .4s" }} />
                  </div>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "8px 0 0" }}>
                    Processing {doneCount} of {items.length}…
                  </p>
                </div>
              )}

              <ul style={{ listStyle: "none", margin: "16px 0 0", padding: 0, display: "grid", gap: 10 }}>
                {items.map((item) => (
                  <li
                    key={item.id}
                    style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--bg)" }}
                  >
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 13.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>
                        {formatBytes(item.size)}
                        {item.status === "done" && item.result ? ` → ${formatBytes(item.result.size)}` : ""}
                        {item.targetMet === false ? " · target size not reachable at lowest quality" : ""}
                      </span>
                      {item.status === "failed" && item.error ? (
                        <span style={{ display: "block", fontSize: 12, color: "#b3261e", marginTop: 2 }}>{item.error}</span>
                      ) : null}
                    </span>
                    <select
                      aria-label={`Output format for ${item.name}`}
                      value={item.formatOverride}
                      disabled={running || item.status === "processing"}
                      onChange={(e) => setItem(item.id, { formatOverride: e.target.value as BulkItem["formatOverride"] })}
                      style={{ ...inputStyle, width: "auto", padding: "7px 10px", fontSize: 13 }}
                    >
                      <option value="">Batch format</option>
                      <option value="jpeg">JPG</option>
                      <option value="png">PNG</option>
                      <option value="webp">WEBP</option>
                    </select>
                    {item.status === "processing" ? (
                      <Loader2 size={17} className="auth-spin" aria-hidden style={{ color: "var(--blue)", flex: "none" }} />
                    ) : item.status === "done" && item.result ? (
                      <>
                        <CheckCircle2 size={17} style={{ color: "#0b6e4c", flex: "none" }} aria-hidden />
                        <a href={item.result.url} download={item.result.filename} aria-label={`Download ${item.result.filename}`} className="btn btn-dark" style={{ padding: "8px 14px", fontSize: 13 }}>
                          <Download size={14} /> {FORMAT_LABEL[item.result.format as OutputFormat] ?? "File"}
                        </a>
                      </>
                    ) : item.status === "failed" ? (
                      <>
                        <XCircle size={17} style={{ color: "#b3261e", flex: "none" }} aria-hidden />
                        <button type="button" disabled={running} onClick={() => void retryItem(item)} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}>
                          Retry
                        </button>
                      </>
                    ) : item.status === "cancelled" ? (
                      <span style={{ fontSize: 12, color: "var(--faint)", fontWeight: 600 }}>Cancelled</span>
                    ) : (
                      <span style={{ fontSize: 12, color: "var(--faint)", fontWeight: 600 }}>Queued</span>
                    )}
                  </li>
                ))}
              </ul>

              {doneItems.length > 0 && (
                <div style={{ marginTop: 18, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" onClick={() => void downloadAllZip()} disabled={!!zipBusy} className="btn btn-blue" style={{ padding: "12px 20px", fontSize: 14 }}>
                    <Package size={16} aria-hidden /> {zipBusy ?? `Download all (${doneItems.length}) as ZIP`}
                  </button>
                  <ShareResultButton originalBytes={totalOriginal} finalBytes={totalFinal} toolTitle="Bulk processing" />
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>
                    Total {formatBytes(totalOriginal)} → {formatBytes(totalFinal)}
                    {totalFinal < totalOriginal ? ` · saved ${formatBytes(totalOriginal - totalFinal)}` : ""}
                  </span>
                </div>
              )}
            </div>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD} aria-label="Batch settings">
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Batch settings</p>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 6px", lineHeight: 1.55 }}>
            Applied to every queued file unless a row overrides its format. One credit quote covers the whole batch.
          </p>

          <Field label="Operation">
            <Segmented label="Batch operation" options={["Convert", "Compress", "Resize"]} value={op === "convert" ? "Convert" : op === "compress" ? "Compress" : "Resize"} onChange={(v) => setOp(v.toLowerCase() as Op)} />
          </Field>

          <Field label={`Output format — ${FORMAT_LABEL[format]}`} hint={op === "compress" ? "PNG is lossless: quality and target size apply to JPG/WebP only." : undefined}>
            <Segmented label="Batch output format" options={["JPG", "PNG", "WEBP"]} value={FORMAT_LABEL[format]} onChange={(v) => setFormat(v === "JPG" ? "jpeg" : v === "PNG" ? "png" : "webp")} />
          </Field>

          {op === "compress" && (
            <>
              <Field label={`Quality — ${quality}`} hint="Lower quality = smaller files. Target-size mode searches quality for you instead.">
                <input type="range" min={5} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} aria-label="Compression quality" style={{ width: "100%", accentColor: "var(--blue)" }} />
              </Field>
              <Field label="Fit each file under a target size" hint="Finds the highest quality that fits — or the smallest possible file, clearly flagged when the target is unreachable. Exact byte sizes can’t be promised.">
                <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                  <input type="checkbox" checked={useTarget} onChange={(e) => setUseTarget(e.target.checked)} />
                  Use target size instead of fixed quality
                </label>
                {useTarget && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
                    <input value={targetKB} onChange={(e) => setTargetKB(e.target.value)} inputMode="numeric" aria-label="Target size in kilobytes" style={{ ...inputStyle, width: 120 }} />
                    <span style={{ fontSize: 13.5, color: "var(--muted)", fontWeight: 600 }}>KB per file</span>
                  </div>
                )}
              </Field>
            </>
          )}

          {op === "resize" && (
            <Field label="Target dimensions" hint="With ratio lock on, each image scales to fit inside these bounds keeping its own ratio.">
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
                  Width px
                  <input value={resizeW} onChange={(e) => setResizeW(e.target.value)} inputMode="numeric" style={{ ...inputStyle, width: 110 }} aria-label="Target width in pixels" />
                </label>
                <span aria-hidden style={{ color: "var(--faint)", marginTop: 18 }}>×</span>
                <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
                  Height px
                  <input value={resizeH} onChange={(e) => setResizeH(e.target.value)} inputMode="numeric" style={{ ...inputStyle, width: 110 }} aria-label="Target height in pixels" />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600, marginTop: 18 }}>
                  <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} /> Lock ratio
                </label>
              </div>
            </Field>
          )}

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4, display: "grid", gap: 10 }}>
            {running ? (
              <button type="button" onClick={() => { cancelRef.current = true; }} className="btn btn-ghost" style={{ width: "100%", padding: "15px 24px" }}>
                <X size={16} aria-hidden /> Cancel remaining files
              </button>
            ) : (
              <button type="button" onClick={() => void runBatch()} disabled={!items.length} className="btn btn-blue" style={{ width: "100%", padding: "16px 24px" }}>
                {items.length ? `Process ${items.length} file${items.length === 1 ? "" : "s"}` : "Add files to start"}
              </button>
            )}
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: 0 }}>
              Runs entirely in your browser — files are never uploaded.
            </p>
          </div>
        </motion.section>
      </div>

      <ErrorBanner message={error} />
    </main>
  );
}
