"use client";
/**
 * PDF & image OCR with Tesseract.js (traditional LSTM OCR — no AI, no
 * server). Scanned PDF pages are rasterized with PDF.js; pages that
 * already carry a text layer are kept verbatim in “scanned-only” mode.
 * The engine downloads once (pinned jsDelivr worker/core + same-origin language data)
 * and your file never leaves the device.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Copy, Check, Download, Loader2, ScanText, Square } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import Magnetic from "../animations/Magnetic";
import { Field, Segmented, inputStyle } from "./controls";
import { ErrorBanner, SURFACE_CARD, TwoColumn, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import { downloadBlob } from "@/lib/image/image-download";
import { loadImageInfo } from "@/lib/image/image-validation";
import { getPdfInfo } from "@/lib/pdf/pdf-validation";
import {
  buildOcrTextFilename,
  cleanOcrText,
  formatOcrPages,
  ocrFileKind,
  preparePdfPages,
  rasterizeImageForOcr,
  recognizePreparedPages,
  summarizeOcrPages,
  validateOcrFile,
  type OcrPageResult,
  type OcrPdfMode,
  type OcrPsm,
} from "@/lib/ocr/ocr";
import { useCreditGate } from "@/components/credits/useCreditGate";
import { useRecordHistory } from "@/components/auth/useRecordHistory";

type Status = "empty" | "ready" | "processing" | "success" | "error";

const PSM_OPTIONS: Array<{ label: string; value: OcrPsm; hint: string }> = [
  { label: "Auto page", value: "3", hint: "Fully automatic page segmentation — best default." },
  { label: "Single column", value: "4", hint: "Assumes one column of text." },
  { label: "Single block", value: "6", hint: "Assumes a uniform block of text." },
  { label: "Sparse text", value: "11", hint: "Finds scattered text (signs, labels, screenshots)." },
];

export default function OcrWorkspace({ tool }: { tool: Tool }) {
  const [status, setStatus] = useState<Status>("empty");
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<"pdf" | "image" | null>(null);
  const [fileMeta, setFileMeta] = useState<{ width: number | null; height: number | null; pages: number | null }>({
    width: null,
    height: null,
    pages: null,
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pdfMode, setPdfMode] = useState<OcrPdfMode>("scanned-only");
  const [psm, setPsm] = useState<OcrPsm>("3");
  const [scale, setScale] = useState("2");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progressLabel, setProgressLabel] = useState("");
  const [progressValue, setProgressValue] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [pageResults, setPageResults] = useState<OcrPageResult[]>([]);
  const [copied, setCopied] = useState(false);

  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const abortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<string | null>(null);
  const runToken = useRef(0);

  const processing = status === "processing";
  const summary = summarizeOcrPages(pageResults);
  const resultText = pageResults.length ? formatOcrPages(pageResults) : "";

  useEffect(() => {
    return () => {
      runToken.current += 1;
      abortRef.current?.abort();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const clearPreview = useCallback(() => {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const onFiles = useCallback(
    async (next: PickedFile[]) => {
      if (processing) return;
      const picked = next.find((f) => f.file);
      runToken.current += 1;
      abortRef.current?.abort();
      setError(null);
      setNotice(null);
      setPageResults([]);
      setProgressValue(0);
      setProgressLabel("");
      if (!picked?.file) {
        setFile(null);
        setKind(null);
        setFileMeta({ width: null, height: null, pages: null });
        clearPreview();
        setStatus("empty");
        return;
      }
      const pickedFile = picked.file;
      const invalid = validateOcrFile(pickedFile);
      if (invalid) {
        setError(invalid);
        setStatus("error");
        return;
      }
      const token = runToken.current;
      const detected = ocrFileKind(pickedFile);
      setFile(pickedFile);
      setKind(detected);
      setStatus("ready");
      clearPreview();
      try {
        if (detected === "image") {
          const info = await loadImageInfo(pickedFile);
          if (token !== runToken.current) {
            URL.revokeObjectURL(info.previewUrl);
            return;
          }
          previewRef.current = info.previewUrl;
          setPreviewUrl(info.previewUrl);
          setFileMeta({ width: info.width, height: info.height, pages: 1 });
        } else {
          const info = await getPdfInfo(pickedFile);
          if (token !== runToken.current) return;
          setFileMeta({ width: Math.round(info.firstPageWidth), height: Math.round(info.firstPageHeight), pages: info.pageCount });
        }
      } catch (err) {
        if (token !== runToken.current) return;
        setError(err instanceof Error ? err.message : "That file couldn’t be read by this browser.");
        setStatus("error");
      }
    },
    [clearPreview, processing]
  );

  const run = async () => {
    if (!file || !kind || processing) return;
    const scaleNum = Math.min(3, Math.max(1, parseFloat(scale) || 2));

    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: file.size,
      imageWidth: kind === "image" ? fileMeta.width : null,
      imageHeight: kind === "image" ? fileMeta.height : null,
      pdfPages: kind === "pdf" ? fileMeta.pages : null,
      outputCount: 1,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      setStatus("error");
      return;
    }

    const token = ++runToken.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("processing");
    setError(null);
    setNotice(null);
    setPageResults([]);
    setProgressValue(0);
    setProgressLabel(kind === "pdf" ? "Rasterizing PDF pages…" : "Preparing image…");

    const onProgress = (event: { phase: string; page: number; total: number; progress: number; status: string }) => {
      if (token !== runToken.current) return;
      if (event.phase === "engine" && event.status.includes("loaded")) setEngineReady(true);
      setProgressLabel(event.status);
      if (event.phase === "rasterize") {
        setProgressValue(0.05 + 0.25 * event.progress);
      } else if (event.phase === "page") {
        const donePages = event.page > 0 ? event.page : 0;
        setProgressValue(0.3 + 0.7 * ((donePages + event.progress) / Math.max(1, event.total)));
      } else {
        setProgressValue((v) => Math.max(v, 0.3 + 0.1 * event.progress));
      }
    };

    try {
      const results =
        kind === "pdf"
          ? await recognizePreparedPages(
              await preparePdfPages(file, { scale: scaleNum }, onProgress, controller.signal),
              { pdfMode, psm, scale: scaleNum },
              onProgress,
              controller.signal
            )
          : await recognizePreparedPages(
              [{ page: 1, blob: await rasterizeImageForOcr(file), embeddedText: "", hasEmbeddedText: false }],
              { pdfMode, psm, scale: scaleNum },
              onProgress,
              controller.signal
            );
      if (token !== runToken.current) {
        void creditSession.refund();
        return;
      }
      setPageResults(results);
      setProgressValue(1);
      setStatus("success");
      void creditSession.settle();
      const textBlob = new Blob([formatOcrPages(results)], { type: "text/plain;charset=utf-8" });
      recordHistory({
        tool_type: tool.slug,
        original_filename: file.name,
        output_filename: buildOcrTextFilename(file.name),
        input_format: file.name.split(".").pop()?.toLowerCase() ?? null,
        output_format: "txt",
        file_size_before: file.size,
        file_size_after: textBlob.size,
      });
    } catch (err) {
      void creditSession.refund();
      if (token !== runToken.current) return;
      if (err instanceof Error && err.name === "AbortError") {
        setNotice("OCR cancelled — no credits were charged and the worker was stopped.");
        setStatus("ready");
        setProgressLabel("");
        setProgressValue(0);
      } else {
        setError(
          err instanceof Error
            ? `${err.message} If this keeps happening, the OCR engine download may be blocked in this browser/network — check your connection and retry.`
            : "OCR failed in this browser. Please retry."
        );
        setStatus("error");
        setProgressLabel("");
        setProgressValue(0);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(resultText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was denied — select the text below and copy it manually.");
    }
  };

  const downloadText = () => {
    if (!file) return;
    const blob = new Blob([formatOcrPages(pageResults)], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, buildOcrTextFilename(file.name));
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      <WorkspaceHeader tool={tool} kicker="Tesseract OCR in your browser — scanned pages to editable text" />
      <ErrorBanner message={error} />
      {notice && (
        <p role="status" style={{ marginTop: 16, fontSize: 13.5, fontWeight: 600, color: "var(--ink-2)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: "11px 14px" }}>
          {notice}
        </p>
      )}

      <TwoColumn
        left={
          <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} aria-label="File and OCR text" style={{ display: "grid", gap: 18 }}>
            <UploadZone
              multiple={false}
              accept="application/pdf,image/*,.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.tif,.tiff"
              hint="PDF or page image · stays on your device"
              onFiles={(f) => void onFiles(f)}
              disabled={processing}
            />

            <div style={SURFACE_CARD}>
              <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 14 }}>
                Source preview
              </p>
              {file ? (
                <div style={{ display: "grid", gap: 12 }}>
                  {kind === "image" && previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previewUrl} alt={file.name} style={{ width: "100%", maxHeight: 380, objectFit: "contain", borderRadius: 14, background: "var(--bg-soft)" }} />
                  ) : (
                    <div style={{ minHeight: 150, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
                      <span style={{ width: 60, height: 60, borderRadius: 18, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                        <ScanText size={26} />
                      </span>
                      <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 14 }}>{file.name}</p>
                      <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
                        {formatBytes(file.size)}
                        {fileMeta.pages ? ` · ${fileMeta.pages} page${fileMeta.pages === 1 ? "" : "s"}` : ""}
                        {fileMeta.width && fileMeta.height ? ` · first page ${fileMeta.width}×${fileMeta.height}pt` : ""}
                      </p>
                      <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 6, maxWidth: 380, lineHeight: 1.6 }}>
                        PDF pages are rasterized locally for OCR; the original file is never uploaded.
                      </p>
                    </div>
                  )}
                  {processing && (
                    <div role="status" aria-live="polite">
                      <p style={{ fontSize: 14, fontWeight: 650, display: "flex", alignItems: "center", gap: 8 }}>
                        <Loader2 size={16} className="auth-spin" /> {progressLabel || "Working…"} {Math.round(progressValue * 100)}%
                      </p>
                      <div style={{ height: 8, borderRadius: 999, background: "var(--bg-soft)", marginTop: 10, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.round(progressValue * 100)}%`, background: "var(--blue)", transition: "width .3s ease" }} />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ minHeight: 170, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
                  <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                    <ScanText size={28} />
                  </span>
                  <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>No file yet</p>
                  <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 330, lineHeight: 1.6 }}>
                    Add a scanned PDF or a photo/screenshot of a page. First run downloads the OCR engine (~6 MB, cached after).
                  </p>
                </div>
              )}
            </div>

            {pageResults.length > 0 && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} style={SURFACE_CARD} aria-label="Recognized text">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                  <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", margin: 0 }}>
                    Recognized text
                  </p>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>
                    {summary.pages} page{summary.pages === 1 ? "" : "s"} · {summary.words} words
                    {summary.avgConfidence != null ? ` · avg confidence ${summary.avgConfidence}%` : ""}
                    {summary.embeddedPages > 0 ? ` · ${summary.embeddedPages} kept from text layer` : ""}
                    {summary.blankPages > 0 ? ` · ${summary.blankPages} blank` : ""}
                  </p>
                </div>
                <pre
                  aria-label="OCR output text"
                  style={{
                    marginTop: 14, whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "inherit",
                    fontSize: 14, lineHeight: 1.65, color: "var(--ink-2)", background: "var(--bg)",
                    border: "1px solid var(--line)", borderRadius: 14, padding: 16, maxHeight: 420, overflowY: "auto",
                  }}
                >
                  {cleanOcrText(resultText)}
                </pre>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
                  <button type="button" className="btn btn-blue" style={{ padding: "11px 18px", fontSize: 14 }} onClick={downloadText}>
                    <Download size={15} /> Download .txt
                  </button>
                  <button type="button" className="btn btn-ghost" style={{ padding: "11px 18px", fontSize: 14 }} onClick={() => void copyText()}>
                    {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied ? "Copied" : "Copy text"}
                  </button>
                </div>
                <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 12, lineHeight: 1.6 }}>
                  OCR output is only as good as the scan — check names, numbers and punctuation before relying on it. This is a plain-text extraction, not a searchable-PDF rebuild.
                </p>
              </motion.div>
            )}
          </motion.section>
        }
        right={
          <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.12 }} style={SURFACE_CARD} aria-label="OCR settings">
            <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>OCR settings</p>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 6px", lineHeight: 1.55 }}>
              English, traditional Tesseract LSTM engine running in a Web Worker. Your file is never uploaded.
            </p>

            <Field label="PDF pages" hint="“Scanned only” keeps any existing embedded text exactly as-is and OCRs the rest. “Every page” rasterizes and OCRs all pages.">
              <Segmented
                label="PDF page mode"
                options={["Scanned only", "Every page"]}
                value={pdfMode === "scanned-only" ? "Scanned only" : "Every page"}
                onChange={(v) => setPdfMode(v === "Scanned only" ? "scanned-only" : "all")}
              />
            </Field>

            <Field label="Page layout" hint={PSM_OPTIONS.find((o) => o.value === psm)?.hint}>
              <Segmented
                label="Page segmentation"
                options={PSM_OPTIONS.map((o) => o.label)}
                value={PSM_OPTIONS.find((o) => o.value === psm)?.label ?? "Auto page"}
                onChange={(v) => {
                  const found = PSM_OPTIONS.find((o) => o.label === v);
                  if (found) setPsm(found.value);
                }}
              />
            </Field>

            <Field label="PDF raster resolution" hint="Higher is sharper for small print but slower and heavier. 2× (≈150–200 dpi for typical pages) suits most scans.">
              <input
                style={{ ...inputStyle, width: 140 }}
                value={scale}
                inputMode="decimal"
                aria-label="PDF raster scale"
                onChange={(e) => setScale(e.target.value)}
              />
              <span style={{ fontSize: 12.5, color: "var(--muted)", marginLeft: 10 }}>× page size (1–3)</span>
            </Field>

            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, display: "grid", gap: 10 }}>
              {processing ? (
                <>
                  <button type="button" onClick={cancel} className="btn btn-ghost" style={{ width: "100%", padding: "15px 24px" }}>
                    <Square size={15} /> Cancel OCR (no charge)
                  </button>
                  <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: 0 }} role="status">
                    {progressLabel || "Working…"}
                  </p>
                </>
              ) : (
                <Magnetic>
                  <button type="button" onClick={() => void run()} disabled={!file} className="btn btn-blue" style={{ width: "100%", padding: "16px 24px" }}>
                    {file ? (engineReady ? "Run OCR" : "Run OCR — first run downloads the engine") : "Add a file to start"}
                  </button>
                </Magnetic>
              )}
              <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: 0, lineHeight: 1.6 }}>
                PDFs are capped at 200 pages per run. Handwriting, heavy skew or low contrast reduce accuracy — the settings above help, within limits.
              </p>
            </div>
          </motion.section>
        }
      />
      {creditGate.modal}
    </main>
  );
}
