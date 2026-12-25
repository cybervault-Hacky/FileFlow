"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  GripVertical,
  Loader2,
  RotateCcw,
} from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import Magnetic from "../animations/Magnetic";
import { Segmented, Field, inputStyle } from "./controls";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import type { PdfEntry, PdfInfo, PdfResult } from "@/lib/pdf/types";
import {
  validatePdfFile,
  getPdfInfo,
  MAX_MERGE_PAGES,
} from "@/lib/pdf/pdf-validation";
import { mergePdfs } from "@/lib/pdf/pdf-merger";
import { extractPages, extractSeparatePdfs } from "@/lib/pdf/pdf-splitter";
import { parsePageRanges } from "@/lib/pdf/page-ranges";
import { downloadPdfBlob } from "@/lib/pdf/pdf-download";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";

type Status = "empty" | "validating" | "ready" | "processing" | "success" | "error";

const panelStyle: React.CSSProperties = {
  marginTop: 18,
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 22,
  padding: 24,
  minHeight: 210,
  display: "flex",
  flexDirection: "column",
};

function Shell({
  tool,
  status,
  error,
  uploadZone,
  preview,
  settings,
  actionLabel,
  actionDisabled,
  onAction,
  footnote,
  overlay,
}: {
  tool: Tool;
  status: Status;
  error: string | null;
  uploadZone: React.ReactNode;
  preview: React.ReactNode;
  settings: React.ReactNode;
  actionLabel: string;
  actionDisabled: boolean;
  onAction: () => void;
  footnote: string;
  overlay?: React.ReactNode;
}) {
  const processing = status === "processing";
  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {overlay}
      <motion.nav
        aria-label="Breadcrumb"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, color: "var(--muted)", flexWrap: "wrap" }}
      >
        <Link href="/app" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <ArrowLeft size={15} /> Dashboard
        </Link>
        <ChevronRight size={14} style={{ color: "var(--faint)" }} />
        <Link href="/app#tools" style={{ fontWeight: 600 }}>{tool.category}</Link>
        <ChevronRight size={14} style={{ color: "var(--faint)" }} />
        <span aria-current="page" style={{ color: "var(--ink)", fontWeight: 650 }}>{tool.title}</span>
      </motion.nav>

      <motion.div
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.08, ease: [0.33, 1, 0.68, 1] }}
        style={{ marginTop: 26 }}
      >
        <h1 className="font-display" style={{ fontSize: "clamp(32px,4.4vw,48px)", fontWeight: 740, letterSpacing: "-0.04em", lineHeight: 1.05 }}>
          {tool.title}
        </h1>
        <p style={{ fontSize: 13, color: "var(--faint)", marginTop: 12 }}>{tool.formats}</p>
      </motion.div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))",
          gap: 22,
          marginTop: 36,
          alignItems: "start",
        }}
      >
        <motion.section
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }}
          aria-label="Files and preview"
        >
          {uploadZone}
          {error && (status === "ready" || status === "success") && (
            <p
              role="alert"
              style={{
                marginTop: 12,
                background: "#fdeceb",
                color: "#b3261e",
                borderRadius: 12,
                padding: "10px 14px",
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              {error}
            </p>
          )}
          <div style={panelStyle}>
            <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 16 }}>
              {status === "success" ? "Result" : "Preview"}
            </p>
            <AnimatePresence mode="wait">{preview}</AnimatePresence>
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }}
          aria-label="Settings"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 26,
            padding: "8px clamp(20px,3vw,30px) 26px",
          }}
        >
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em", paddingTop: 20 }}>
            Settings
          </p>
          <div style={{ pointerEvents: processing ? "none" : "auto", opacity: processing ? 0.55 : 1, transition: "opacity .3s" }}>
            {settings}
          </div>
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4 }}>
            <Magnetic>
              <button
                type="button"
                onClick={onAction}
                disabled={actionDisabled}
                className="btn btn-blue"
                style={{ width: "100%", padding: "16px 24px" }}
              >
                {processing && <Loader2 size={17} style={{ animation: "spin 1s linear infinite" }} />}
                {actionLabel}
              </button>
            </Magnetic>
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", marginTop: 12, lineHeight: 1.6 }}>
              {footnote}
            </p>
          </div>
        </motion.section>
      </div>
    </main>
  );
}

function StateBlock({
  kind,
  children,
}: {
  kind: "empty" | "processing" | "validating" | "error" | "ready" | "success";
  children: React.ReactNode;
}) {
  return (
    <motion.div
      key={kind}
      initial={{ opacity: 0, y: kind === "success" ? 14 : 0 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: [0.33, 1, 0.68, 1] }}
      style={{ flex: 1 }}
    >
      {children}
    </motion.div>
  );
}

const spinStyle: React.CSSProperties = { color: "var(--blue)", animation: "spin 1s linear infinite" };
const spinTag = <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>;

/** Shared upload validator: header → size → real parse (incl. encryption). */
async function validatePdf(file: File): Promise<string | null> {
  const check = await validatePdfFile(file);
  return check.ok ? null : check.error;
}

const ACCEPT_PDF = "application/pdf,.pdf";

/* ================================ MERGER ================================ */

function Merger({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const [status, setStatus] = useState<Status>("empty");
  const [entries, setEntries] = useState<PdfEntry[]>([]);
  const [result, setResult] = useState<PdfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoneKey, setZoneKey] = useState(0);
  const runToken = useRef(0);
  const resultRef = useRef<PdfResult | null>(null);
  const entriesRef = useRef<PdfEntry[]>([]);
  const processing = status === "processing";

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(
    () => () => {
      runToken.current += 1;
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    },
    []
  );

  const clearResult = useCallback(() => {
    if (resultRef.current) {
      URL.revokeObjectURL(resultRef.current.url);
      resultRef.current = null;
    }
    setResult(null);
  }, []);

  const invalidate = useCallback(() => {
    runToken.current += 1;
    clearResult();
    setError(null);
    setStatus((s) => (s === "success" || s === "error" ? (entriesRef.current.length ? "ready" : "empty") : s));
  }, [clearResult]);

  const resetAll = useCallback(() => {
    runToken.current += 1;
    clearResult();
    setEntries([]);
    setError(null);
    setStatus("empty");
    setZoneKey((k) => k + 1);
  }, [clearResult]);

  const onFiles = useCallback(
    async (next: PickedFile[]) => {
      if (processing) return;
      const kept = entriesRef.current.filter((e) => next.some((n) => n.id === e.id));
      const fresh = next.filter((n) => n.file && !kept.some((e) => e.id === n.id));
      const placeholders: PdfEntry[] = fresh.map((n) => ({
        id: n.id,
        file: n.file!,
        name: n.name,
        size: n.size,
        pageCount: 0,
        firstPageWidth: 0,
        firstPageHeight: 0,
      }));
      const merged = [...kept, ...placeholders];
      setEntries(merged);
      entriesRef.current = merged;
      clearResult();
      setError(null);
      setStatus(merged.length ? "ready" : "empty");
      for (const n of fresh) {
        if (!n.file) continue;
        try {
          const info = await getPdfInfo(n.file);
          const updated = entriesRef.current.map((e) => (e.id === n.id ? { ...e, ...info } : e));
          entriesRef.current = updated;
          setEntries(updated);
        } catch {
          /* validateFile already gated entry; ignore late failures */
        }
      }
    },
    [clearResult, processing]
  );

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= entries.length) return;
    invalidate();
    const copy = [...entriesRef.current];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    entriesRef.current = copy;
    setEntries(copy);
  };

  const totalPages = entries.reduce((s, e) => s + e.pageCount, 0);
  const totalSize = entries.reduce((s, e) => s + e.size, 0);
  const infosLoaded = entries.length > 0 && entries.every((e) => e.pageCount > 0);
  const overCap = totalPages > MAX_MERGE_PAGES;

  const run = async () => {
    if (!entries.length || processing || !infosLoaded || overCap) return;
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: entriesRef.current.length,
      totalBytes: entriesRef.current.reduce((sum, e) => sum + e.size, 0),
      pdfPages: entriesRef.current.reduce((sum, e) => sum + e.pageCount, 0),
      outputCount: 1,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      setStatus("error");
      return;
    }
    const token = ++runToken.current;
    setStatus("processing");
    setError(null);
    clearResult();
    try {
      const out = await mergePdfs(entriesRef.current.map((e) => e.file));
      if (token !== runToken.current) { void creditSession.refund(); return; }
      const res: PdfResult = { ...out, url: URL.createObjectURL(out.blob) };
      resultRef.current = res;
      setResult(res);
      setStatus("success");
      void creditSession.settle();
      // Metadata-only history for signed-in users; never blocks the result.
      const inputs = entriesRef.current;
      recordHistory({
        tool_type: tool.slug,
        original_filename: inputs.map((e) => e.name).join(", "),
        output_filename: res.filename,
        input_format: "pdf",
        output_format: "pdf",
        file_size_before: inputs.reduce((s, e) => s + e.size, 0),
        file_size_after: res.size,
      });
    } catch (err) {
      void creditSession.refund();
      if (token !== runToken.current) return;
      setError(err instanceof Error ? err.message : "Merging failed. Please try again.");
      setStatus("error");
    }
  };

  const changePct = result && totalSize ? Math.round((1 - result.size / totalSize) * 100) : 0;

  return (
    <Shell
      overlay={creditGate.modal}
      tool={tool}
      status={status}
      error={error}
      footnote="Runs entirely in your browser — nothing is uploaded."
      actionLabel={
        processing
          ? "Merging…"
          : !entries.length
            ? "Add PDFs to merge"
            : "Merge PDFs"
      }
      actionDisabled={!entries.length || processing || !infosLoaded || overCap}
      onAction={run}
      uploadZone={
        <UploadZone
          key={zoneKey}
          multiple
          accept={ACCEPT_PDF}
          hint="PDF · max 50 MB per file"
          disabled={processing}
          validateFile={validatePdf}
          onError={(msg) => {
            setError(msg);
            setStatus((s) => (s === "ready" || s === "success" ? s : "error"));
          }}
          onFiles={onFiles}
        />
      }
      preview={
        processing ? (
          <StateBlock kind="processing">
            <div role="status" aria-live="polite" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
              <Loader2 size={34} style={spinStyle} />
              {spinTag}
              <p style={{ fontSize: 15, fontWeight: 650, marginTop: 16 }}>Merging your PDFs…</p>
              <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 6 }}>In your browser — your files are never uploaded.</p>
            </div>
          </StateBlock>
        ) : status === "success" && result ? (
          <StateBlock kind="success">
            <div style={{ textAlign: "center" }}>
              <span style={{ width: 64, height: 64, borderRadius: 20, background: "#fdeceb", color: "#E5484D", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <FileText size={28} />
              </span>
              <p style={{ fontSize: 15.5, fontWeight: 680, marginTop: 14 }}>{result.filename}</p>
            </div>
            <dl style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 18px", marginTop: 18 }}>
              {[
                ["Output size", formatBytes(result.size)],
                ["Pages", `${result.pageCount}`],
                ["Format", "PDF"],
                ["vs originals total", changePct > 0 ? `${changePct}% smaller` : changePct < 0 ? `${Math.abs(changePct)}% larger` : "Same size"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt style={{ fontSize: 11.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--faint)", fontWeight: 700 }}>{k}</dt>
                  <dd style={{ fontSize: 14.5, fontWeight: 650, marginTop: 3 }}>{v}</dd>
                </div>
              ))}
            </dl>
            <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
              <a href={result.url} download={result.filename} className="btn btn-blue" style={{ padding: "13px 22px", fontSize: 14.5, flex: 1, minWidth: 180 }}>
                <Download size={16} /> Download merged PDF
              </a>
              <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "13px 20px", fontSize: 14.5 }}>
                <RotateCcw size={15} /> New PDFs
              </button>
            </div>
          </StateBlock>
        ) : status === "error" ? (
          <StateBlock kind="error">
            <div role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "12px 0" }}>
              <span style={{ width: 60, height: 60, borderRadius: 999, background: "#fdeceb", color: "#b3261e", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <AlertTriangle size={27} />
              </span>
              <p style={{ fontSize: 15.5, fontWeight: 680, marginTop: 16 }}>Something went wrong</p>
              <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6, maxWidth: 380, lineHeight: 1.65 }}>{error}</p>
              <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap", justifyContent: "center" }}>
                {entries.length > 0 && (
                  <button type="button" onClick={run} className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14 }}>
                    Try again
                  </button>
                )}
                <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "12px 20px", fontSize: 14 }}>
                  <RotateCcw size={15} /> Start over
                </button>
              </div>
            </div>
          </StateBlock>
        ) : entries.length ? (
          <StateBlock kind="ready">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
              <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                <FileText size={28} />
              </span>
              <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>
                {entries.length} PDF{entries.length === 1 ? "" : "s"} ready to merge
              </p>
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 320, lineHeight: 1.6 }}>
                {infosLoaded ? `${totalPages} pages · ${formatBytes(totalSize)} total` : "Reading page counts…"}
              </p>
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 8, lineHeight: 1.6 }}>
                Reorder in Settings, then merge.
              </p>
            </div>
          </StateBlock>
        ) : (
          <StateBlock kind="empty">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
              <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                <FileText size={28} />
              </span>
              <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>Nothing here yet</p>
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 300, lineHeight: 1.6 }}>
                Add PDFs above and they will appear here.
              </p>
            </div>
          </StateBlock>
        )
      }
      settings={
        <Field label="Merge order">
          {entries.length ? (
            <>
              <div style={{ display: "grid", gap: 8 }}>
                {entries.map((e, idx) => (
                  <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--line)", borderRadius: 13, padding: "10px 13px", background: "var(--surface)" }}>
                    <GripVertical size={16} style={{ color: "var(--faint)", flexShrink: 0 }} />
                    <span className="font-display" style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)", width: 26 }}>{idx + 1}.</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.name}</span>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>
                        {e.pageCount > 0 ? `${e.pageCount} page${e.pageCount === 1 ? "" : "s"} · ` : "Reading… "}{formatBytes(e.size)}
                      </span>
                    </span>
                    <button aria-label={`Move ${e.name} up`} disabled={idx === 0} onClick={() => move(idx, -1)} style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", opacity: idx === 0 ? 0.3 : 1 }}>
                      Up
                    </button>
                    <button aria-label={`Move ${e.name} down`} disabled={idx === entries.length - 1} onClick={() => move(idx, 1)} style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", opacity: idx === entries.length - 1 ? 0.3 : 1 }}>
                      Down
                    </button>
                  </div>
                ))}
              </div>
              {infosLoaded && (
                <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 12 }}>
                  <strong style={{ color: "var(--ink)" }}>{totalPages} pages</strong> in the merged document
                  {overCap ? ` — over the ${MAX_MERGE_PAGES}-page browser limit; remove a file to continue.` : "."}
                </p>
              )}
            </>
          ) : (
            <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
              Add two or more PDFs and they will appear here, ready to reorder.
            </p>
          )}
        </Field>
      }
    />
  );
}

/* ================================ SPLITTER ================================ */

function Splitter({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const [status, setStatus] = useState<Status>("empty");
  const [source, setSource] = useState<PdfInfo | null>(null);
  const [rangeInput, setRangeInput] = useState("");
  const [mode, setMode] = useState("One PDF");
  const [results, setResults] = useState<PdfResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [zoneKey, setZoneKey] = useState(0);
  const runToken = useRef(0);
  const resultsRef = useRef<PdfResult[]>([]);
  const sourceRef = useRef<PdfInfo | null>(null);
  const processing = status === "processing";

  useEffect(
    () => () => {
      runToken.current += 1;
      resultsRef.current.forEach((r) => URL.revokeObjectURL(r.url));
    },
    []
  );

  const clearResults = useCallback(() => {
    resultsRef.current.forEach((r) => URL.revokeObjectURL(r.url));
    resultsRef.current = [];
    setResults([]);
  }, []);

  const invalidate = useCallback(() => {
    runToken.current += 1;
    clearResults();
    setError(null);
    setStatus((s) => (s === "success" || s === "error" ? (sourceRef.current ? "ready" : "empty") : s));
  }, [clearResults]);

  const resetAll = useCallback(() => {
    runToken.current += 1;
    clearResults();
    sourceRef.current = null;
    setSource(null);
    setRangeInput("");
    setError(null);
    setStatus("empty");
    setZoneKey((k) => k + 1);
  }, [clearResults]);

  const onFiles = useCallback(
    async (next: PickedFile[]) => {
      if (processing) return;
      const picked = next.find((n) => n.file);
      if (!picked?.file) {
        runToken.current += 1;
        clearResults();
        sourceRef.current = null;
        setSource(null);
        setRangeInput("");
        setError(null);
        setStatus("empty");
        return;
      }
      const token = ++runToken.current;
      setStatus("validating");
      setError(null);
      clearResults();
      try {
        const info = await getPdfInfo(picked.file);
        if (token !== runToken.current) return;
        sourceRef.current = info;
        setSource(info);
        setRangeInput(`1-${Math.min(info.pageCount, 3)}`);
        setStatus("ready");
      } catch (err) {
        if (token !== runToken.current) return;
        setError(err instanceof Error ? err.message : "That PDF couldn’t be loaded.");
        setStatus("error");
      }
    },
    [clearResults, processing]
  );

  const parsed = source ? parsePageRanges(rangeInput, source.pageCount) : null;
  const rangeError = parsed && !parsed.ok ? parsed.error : null;

  const run = async () => {
    if (!source || processing || !parsed?.ok) return;
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: source.size,
      pdfPages: parsed.pages.length,
      outputCount: mode === "One PDF" ? 1 : parsed.pages.length,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      setStatus("error");
      return;
    }
    const token = ++runToken.current;
    setStatus("processing");
    setError(null);
    clearResults();
    try {
      const outs =
        mode === "One PDF"
          ? [await extractPages(source.file, parsed.pages, parsed.ranges)]
          : await extractSeparatePdfs(source.file, parsed.pages);
      if (token !== runToken.current) { void creditSession.refund(); return; }
      const res = outs.map((o) => ({ ...o, url: URL.createObjectURL(o.blob) }));
      resultsRef.current = res;
      setResults(res);
      setStatus("success");
      void creditSession.settle();
      // Metadata-only history for signed-in users; never blocks the result.
      for (const r of res) {
        recordHistory({
          tool_type: tool.slug,
          original_filename: source.file.name,
          output_filename: r.filename,
          input_format: "pdf",
          output_format: "pdf",
          file_size_before: source.size,
          file_size_after: r.size,
        });
      }
    } catch (err) {
      void creditSession.refund();
      if (token !== runToken.current) return;
      setError(err instanceof Error ? err.message : "Extraction failed. Please try again.");
      setStatus("error");
    }
  };

  const downloadAll = async () => {
    for (const r of resultsRef.current) {
      downloadPdfBlob(r.url, r.filename);
      await new Promise((res) => setTimeout(res, 450));
    }
  };

  const single = results.length === 1 ? results[0] : null;

  return (
    <Shell
      overlay={creditGate.modal}
      tool={tool}
      status={status}
      error={error}
      footnote="Runs entirely in your browser — nothing is uploaded."
      actionLabel={
        processing ? "Extracting…" : !source ? "Add a PDF first" : "Extract pages"
      }
      actionDisabled={!source || processing || !parsed?.ok}
      onAction={run}
      uploadZone={
        <UploadZone
          key={zoneKey}
          multiple={false}
          accept={ACCEPT_PDF}
          hint="PDF · max 50 MB"
          disabled={processing}
          validateFile={validatePdf}
          onError={(msg) => {
            setError(msg);
            setStatus((s) => (s === "ready" || s === "success" ? s : "error"));
          }}
          onFiles={onFiles}
        />
      }
      preview={
        processing ? (
          <StateBlock kind="processing">
            <div role="status" aria-live="polite" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
              <Loader2 size={34} style={spinStyle} />
              {spinTag}
              <p style={{ fontSize: 15, fontWeight: 650, marginTop: 16 }}>Extracting pages…</p>
              <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 6 }}>In your browser — your file is never uploaded.</p>
            </div>
          </StateBlock>
        ) : status === "success" && results.length ? (
          <StateBlock kind="success">
            {single ? (
              <>
                <div style={{ textAlign: "center" }}>
                  <span style={{ width: 64, height: 64, borderRadius: 20, background: "#fdeceb", color: "#E5484D", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    <FileText size={28} />
                  </span>
                  <p style={{ fontSize: 15.5, fontWeight: 680, marginTop: 14 }}>{single.filename}</p>
                </div>
                <dl style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 18px", marginTop: 18 }}>
                  {[
                    ["Output size", formatBytes(single.size)],
                    ["Pages extracted", `${single.pageCount}`],
                    ["Format", "PDF"],
                    ["From", `${source?.pageCount ?? "—"} pages`],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt style={{ fontSize: 11.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--faint)", fontWeight: 700 }}>{k}</dt>
                      <dd style={{ fontSize: 14.5, fontWeight: 650, marginTop: 3 }}>{v}</dd>
                    </div>
                  ))}
                </dl>
                <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
                  <a href={single.url} download={single.filename} className="btn btn-blue" style={{ padding: "13px 22px", fontSize: 14.5, flex: 1, minWidth: 180 }}>
                    <Download size={16} /> Download {single.filename}
                  </a>
                  <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "13px 20px", fontSize: 14.5 }}>
                    <RotateCcw size={15} /> New PDF
                  </button>
                </div>
              </>
            ) : (
              <>
                <p style={{ fontSize: 15, fontWeight: 680 }}>
                  {results.length} separate PDFs ready
                </p>
                <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
                  {results.map((r) => (
                    <div key={r.filename} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--line)", borderRadius: 13, padding: "10px 13px" }}>
                      <FileText size={17} style={{ color: "#E5484D", flexShrink: 0 }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.filename}</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>{formatBytes(r.size)}</span>
                      </span>
                      <a
                        href={r.url}
                        download={r.filename}
                        aria-label={`Download ${r.filename}`}
                        style={{ width: 34, height: 34, borderRadius: 999, border: "1px solid var(--line-2)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--blue)", flexShrink: 0 }}
                      >
                        <Download size={15} />
                      </a>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
                  <button type="button" onClick={downloadAll} className="btn btn-blue" style={{ padding: "13px 22px", fontSize: 14.5, flex: 1, minWidth: 180 }}>
                    <Download size={16} /> Download all
                  </button>
                  <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "13px 20px", fontSize: 14.5 }}>
                    <RotateCcw size={15} /> New PDF
                  </button>
                </div>
                <p style={{ fontSize: 12, color: "var(--faint)", marginTop: 10, lineHeight: 1.55 }}>
                  Your browser may ask before downloading multiple files.
                </p>
              </>
            )}
          </StateBlock>
        ) : status === "error" ? (
          <StateBlock kind="error">
            <div role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "12px 0" }}>
              <span style={{ width: 60, height: 60, borderRadius: 999, background: "#fdeceb", color: "#b3261e", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <AlertTriangle size={27} />
              </span>
              <p style={{ fontSize: 15.5, fontWeight: 680, marginTop: 16 }}>Something went wrong</p>
              <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6, maxWidth: 380, lineHeight: 1.65 }}>{error}</p>
              <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap", justifyContent: "center" }}>
                {source && parsed?.ok && (
                  <button type="button" onClick={run} className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14 }}>
                    Try again
                  </button>
                )}
                <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "12px 20px", fontSize: 14 }}>
                  <RotateCcw size={15} /> Start over
                </button>
              </div>
            </div>
          </StateBlock>
        ) : status === "validating" ? (
          <StateBlock kind="validating">
            <div role="status" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "18px 0" }}>
              <Loader2 size={30} style={spinStyle} />
              {spinTag}
              <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 14 }}>Reading your PDF…</p>
            </div>
          </StateBlock>
        ) : source ? (
          <StateBlock kind="ready">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
              <span style={{ width: 64, height: 64, borderRadius: 20, background: "#fdeceb", color: "#E5484D", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <FileText size={28} />
              </span>
              <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {source.file.name}
              </p>
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, lineHeight: 1.6 }}>
                {source.pageCount} pages · {formatBytes(source.size)} · page 1 is {Math.round(source.firstPageWidth)} × {Math.round(source.firstPageHeight)} pt
              </p>
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 8, lineHeight: 1.6 }}>
                Choose pages in Settings, then extract.
              </p>
            </div>
          </StateBlock>
        ) : (
          <StateBlock kind="empty">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}>
              <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                <FileText size={28} />
              </span>
              <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>Nothing here yet</p>
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 300, lineHeight: 1.6 }}>
                Add a PDF above and its page count will appear here.
              </p>
            </div>
          </StateBlock>
        )
      }
      settings={
        <>
          <Field
            label="Pages to extract"
            hint="Examples: 1-3 · 1,3,5 · 2-5,8,10-12. Pages keep the order you list them."
          >
            <input
              style={inputStyle}
              value={rangeInput}
              onChange={(e) => {
                invalidate();
                setRangeInput(e.target.value);
              }}
              placeholder={source ? `1-${source.pageCount}` : "e.g. 1-3, 5"}
              aria-label="Page range"
              aria-invalid={!!rangeError}
              disabled={!source}
            />
            {source && rangeError && (
              <p role="alert" style={{ fontSize: 13, color: "#b3261e", marginTop: 9, lineHeight: 1.55 }}>
                {rangeError}
              </p>
            )}
            {source && parsed?.ok && (
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 9 }}>
                <strong style={{ color: "var(--ink)" }}>{parsed.pages.length} page{parsed.pages.length === 1 ? "" : "s"}</strong> selected, in your listed order.
              </p>
            )}
            {!source && (
              <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 9 }}>
                Add a PDF first — its page count appears here.
              </p>
            )}
          </Field>
          <Field label="Output">
            <Segmented
              label="Split output"
              options={["One PDF", "Separate PDFs"]}
              value={mode}
              onChange={(v) => {
                invalidate();
                setMode(v);
              }}
            />
          </Field>
        </>
      }
    />
  );
}

export default function PdfWorkspace({ tool }: { tool: Tool }) {
  if (tool.slug === "pdf-merger") return <Merger tool={tool} />;
  return <Splitter tool={tool} />;
}
