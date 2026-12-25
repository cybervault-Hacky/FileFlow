"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Download,
  FileImage,
  Loader2,
  RotateCcw,
} from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import Magnetic from "../animations/Magnetic";
import { Segmented, Field, inputStyle } from "./controls";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import type { ImageInfo, OutputFormat, ProcessedImage } from "@/lib/image/types";
import { loadImageInfo, validateImageFile, validateOutputDimensions } from "@/lib/image/image-validation";
import { convertImage } from "@/lib/image/image-converter";
import { compressImage, QUALITY_PRESETS } from "@/lib/image/image-compressor";
import { resizeImage, RESIZE_PRESETS } from "@/lib/image/image-resizer";
import { sizeChangePercent } from "@/lib/image/image-processor";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";

type Status = "empty" | "validating" | "ready" | "processing" | "success" | "error";

const checkerboard: React.CSSProperties = {
  backgroundImage:
    "conic-gradient(#e9e6db 25%, #ffffff 0 50%, #e9e6db 0 75%, #ffffff 0)",
  backgroundSize: "20px 20px",
};

const fmtLabel = (f: OutputFormat) => (f === "jpeg" ? "JPG" : f.toUpperCase());

export default function ImageWorkspace({ tool }: { tool: Tool }) {
  const [status, setStatus] = useState<Status>("empty");
  const [source, setSource] = useState<ImageInfo | null>(null);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoneKey, setZoneKey] = useState(0);

  // converter
  const [convertFormat, setConvertFormat] = useState<OutputFormat>("jpeg");
  // compressor
  const [compressFormat, setCompressFormat] = useState<OutputFormat>("jpeg");
  const [quality, setQuality] = useState(75);
  // resizer
  const [resWidth, setResWidth] = useState("");
  const [resHeight, setResHeight] = useState("");
  const [lockRatio, setLockRatio] = useState(true);
  const [resizeFormatSel, setResizeFormatSel] = useState<string>("Original");

  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const runToken = useRef(0);
  const resultRef = useRef<ProcessedImage | null>(null);
  const sourceRef = useRef<ImageInfo | null>(null);
  const processing = status === "processing";

  const clearResult = useCallback(() => {
    if (resultRef.current) {
      URL.revokeObjectURL(resultRef.current.url);
      resultRef.current = null;
    }
    setResult(null);
  }, []);

  const clearSource = useCallback(() => {
    if (sourceRef.current) {
      URL.revokeObjectURL(sourceRef.current.previewUrl);
      sourceRef.current = null;
    }
    setSource(null);
  }, []);

  const invalidateResult = useCallback(() => {
    runToken.current += 1;
    clearResult();
    setError(null);
    setStatus((s) => (s === "success" || s === "error" ? "ready" : s));
  }, [clearResult]);

  const resetAll = useCallback(() => {
    runToken.current += 1;
    clearResult();
    clearSource();
    setError(null);
    setStatus("empty");
    setZoneKey((k) => k + 1); // remount UploadZone to clear its list
  }, [clearResult, clearSource]);

  // Revoke object URLs on unmount (refs always hold the live URLs).
  useEffect(() => {
    return () => {
      runToken.current += 1;
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.previewUrl);
    };
  }, []);

  const validateFile = useCallback(async (file: File) => {
    const check = await validateImageFile(file);
    return check.ok ? null : check.error;
  }, []);

  const onFiles = useCallback(
    async (next: PickedFile[]) => {
      if (processing) return;
      const picked = next.find((f) => f.file);
      if (!picked?.file) {
        // removed in the zone → clear staging
        runToken.current += 1;
        clearResult();
        clearSource();
        setError(null);
        setStatus("empty");
        return;
      }
      const token = ++runToken.current;
      setStatus("validating");
      setError(null);
      clearResult();
      try {
        const info = await loadImageInfo(picked.file);
        if (token !== runToken.current) {
          URL.revokeObjectURL(info.previewUrl);
          return;
        }
        clearSource();
        sourceRef.current = info;
        setSource(info);
        if (tool.slug === "image-resizer") {
          setResWidth(String(info.width));
          setResHeight(String(info.height));
        }
        if (tool.slug === "image-converter") {
          // sensible default: never "convert" to the format it already is
          if (info.mime === "image/png") setConvertFormat("jpeg");
          else if (info.mime === "image/webp") setConvertFormat("png");
          else setConvertFormat("jpeg");
        }
        setStatus("ready");
      } catch (err) {
        if (token !== runToken.current) return;
        setError(err instanceof Error ? err.message : "That image couldn’t be loaded.");
        setStatus("error");
      }
    },
    [clearResult, clearSource, processing, tool.slug]
  );

  const resTarget = {
    width: parseInt(resWidth, 10),
    height: parseInt(resHeight, 10),
  };
  const resDimError =
    tool.slug === "image-resizer" && source && !processing
      ? validateOutputDimensions(resTarget.width, resTarget.height)
      : null;

  const resolvedResizeFormat = (): OutputFormat => {
    if (resizeFormatSel === "JPG") return "jpeg";
    if (resizeFormatSel === "PNG") return "png";
    if (resizeFormatSel === "WEBP") return "webp";
    const mime = source?.mime ?? "image/png";
    return mime === "image/jpeg" ? "jpeg" : mime === "image/webp" ? "webp" : "png";
  };

  const run = async () => {
    if (!source || processing) return;
    if (tool.slug === "image-resizer" && resDimError) return;
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: source.size,
      imageWidth: source.width,
      imageHeight: source.height,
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
    const natural = { width: source.width, height: source.height };
    try {
      const out =
        tool.slug === "image-converter"
          ? await convertImage(source.file, convertFormat, natural)
          : tool.slug === "image-compressor"
            ? await compressImage(source.file, {
                format: compressFormat,
                quality: quality / 100,
                natural,
              })
            : await resizeImage(source.file, {
                width: resTarget.width,
                height: resTarget.height,
                format: resolvedResizeFormat(),
              });
      if (token !== runToken.current) { void creditSession.refund(); return; }
      const processed: ProcessedImage = { ...out, url: URL.createObjectURL(out.blob) };
      resultRef.current = processed;
      setResult(processed);
      setStatus("success");
      void creditSession.settle();
      // Metadata-only history for signed-in users; never blocks the result.
      recordHistory({
        tool_type: tool.slug,
        original_filename: source.file.name,
        output_filename: processed.filename,
        input_format: source.mime.split("/")[1] ?? null,
        output_format: processed.extension || processed.format,
        file_size_before: source.size,
        file_size_after: processed.size,
      });
    } catch (err) {
      void creditSession.refund();
      if (token !== runToken.current) return;
      setError(
        err instanceof Error ? err.message : "Processing failed. Please try again."
      );
      setStatus("error");
    }
  };

  const onWidth = (v: string) => {
    invalidateResult();
    setResWidth(v);
    const w = parseInt(v, 10);
    if (lockRatio && source && Number.isFinite(w) && w > 0) {
      setResHeight(String(Math.max(1, Math.round((w * source.height) / source.width))));
    }
  };
  const onHeight = (v: string) => {
    invalidateResult();
    setResHeight(v);
    const h = parseInt(v, 10);
    if (lockRatio && source && Number.isFinite(h) && h > 0) {
      setResWidth(String(Math.max(1, Math.round((h * source.width) / source.height))));
    }
  };
  const applyPreset = (w: number, h: number) => {
    invalidateResult();
    setLockRatio(false);
    setResWidth(String(w));
    setResHeight(String(h));
  };

  const actionLabel =
    status === "processing"
      ? "Processing…"
      : !source
        ? "Add an image first"
        : tool.slug === "image-converter"
          ? `Convert to ${fmtLabel(convertFormat)}`
          : tool.slug === "image-compressor"
            ? "Compress image"
            : "Resize image";

  const change = sizeChangePercent(
    source?.size ?? 0,
    result?.size ?? 0
  );

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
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
        <p style={{ fontSize: 13, color: "var(--faint)", marginTop: 12 }}>
          {tool.slug === "image-converter"
            ? "JPG · PNG · WEBP · processed locally"
            : tool.slug === "image-compressor"
              ? "JPG · WEBP · PNG · processed locally"
              : "Custom size · processed locally"}
        </p>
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
          <UploadZone
            key={zoneKey}
            multiple={false}
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/heic,image/heif"
            hint="JPG, PNG, WEBP, GIF, AVIF, BMP · max 25 MB"
            disabled={processing}
            validateFile={validateFile}
            onError={(msg) => {
              setError(msg);
              setStatus((s) => (s === "ready" || s === "success" ? s : "error"));
            }}
            onFiles={onFiles}
          />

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

          <div
            style={{
              marginTop: 18,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 22,
              padding: 24,
              minHeight: 210,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 16 }}>
              {status === "success" && result ? "Result" : "Preview"}
            </p>

            <AnimatePresence mode="wait">
              {status === "processing" ? (
                <motion.div
                  key="processing"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  role="status"
                  aria-live="polite"
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}
                >
                  <Loader2 size={34} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                  <p style={{ fontSize: 15, fontWeight: 650, marginTop: 16 }}>
                    {tool.slug === "image-converter"
                      ? "Converting…"
                      : tool.slug === "image-compressor"
                        ? "Compressing…"
                        : "Resizing…"}
                  </p>
                  <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 6 }}>
                    In your browser — your file is never uploaded.
                  </p>
                </motion.div>
              ) : status === "validating" ? (
                <motion.div
                  key="validating"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  role="status"
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}
                >
                  <Loader2 size={30} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
                  <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 14 }}>Checking your image…</p>
                </motion.div>
              ) : status === "error" ? (
                <motion.div
                  key="error"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  role="alert"
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "12px 0" }}
                >
                  <span style={{ width: 60, height: 60, borderRadius: 999, background: "#fdeceb", color: "#b3261e", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    <AlertTriangle size={27} />
                  </span>
                  <p style={{ fontSize: 15.5, fontWeight: 680, marginTop: 16 }}>Something went wrong</p>
                  <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6, maxWidth: 380, lineHeight: 1.65 }}>{error}</p>
                  <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap", justifyContent: "center" }}>
                    {source && (
                      <button type="button" onClick={run} className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14 }}>
                        Try again
                      </button>
                    )}
                    <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "12px 20px", fontSize: 14 }}>
                      <RotateCcw size={15} /> Start over
                    </button>
                  </div>
                </motion.div>
              ) : status === "success" && result && source ? (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5, ease: [0.33, 1, 0.68, 1] }}
                  style={{ flex: 1 }}
                >
                  <div style={{ ...checkerboard, borderRadius: 16, border: "1px solid var(--line)", padding: 10, display: "flex", justifyContent: "center" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={result.url}
                      alt={`Processed ${result.filename}`}
                      style={{ maxWidth: "100%", maxHeight: 260, objectFit: "contain", borderRadius: 10 }}
                    />
                  </div>
                  <dl style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 18px", marginTop: 18 }}>
                    {[
                      ["Output size", formatBytes(result.size)],
                      ["Format", `${result.mime} (.${result.extension})`],
                      ["Dimensions", `${result.width} × ${result.height}px`],
                      [
                        "vs original",
                        change > 0
                          ? `${change}% smaller`
                          : change < 0
                            ? `${Math.abs(change)}% larger`
                            : "Same size",
                      ],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt style={{ fontSize: 11.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--faint)", fontWeight: 700 }}>{k}</dt>
                        <dd style={{ fontSize: 14.5, fontWeight: 650, marginTop: 3 }}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {tool.slug === "image-compressor" && change < 0 && (
                    <p role="status" style={{ fontSize: 13, color: "#9a6a0a", background: "#fdf3e0", borderRadius: 12, padding: "10px 14px", marginTop: 14, lineHeight: 1.55 }}>
                      This output is larger than your original — try a lower quality or a different format.
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
                    <a
                      href={result.url}
                      download={result.filename}
                      className="btn btn-blue"
                      style={{ padding: "13px 22px", fontSize: 14.5, flex: 1, minWidth: 180 }}
                    >
                      <Download size={16} /> Download {result.filename}
                    </a>
                    <button type="button" onClick={resetAll} className="btn btn-ghost" style={{ padding: "13px 20px", fontSize: 14.5 }}>
                      <RotateCcw size={15} /> New image
                    </button>
                  </div>
                </motion.div>
              ) : source ? (
                <motion.div
                  key="ready"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  style={{ flex: 1 }}
                >
                  <div style={{ ...checkerboard, borderRadius: 16, border: "1px solid var(--line)", padding: 10, display: "flex", justifyContent: "center" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={source.previewUrl}
                      alt={source.file.name}
                      style={{ maxWidth: "100%", maxHeight: 260, objectFit: "contain", borderRadius: 10 }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 16, fontSize: 13.5, color: "var(--muted)" }}>
                    <span><strong style={{ color: "var(--ink)" }}>{source.width} × {source.height}px</strong></span>
                    <span>{source.mime.replace("image/", "").toUpperCase()}</span>
                    <span>{formatBytes(source.size)}</span>
                  </div>
                  <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 8, lineHeight: 1.6 }}>
                    Ready — adjust the settings, then process.
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}
                >
                  <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                    <FileImage size={28} />
                  </span>
                  <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>Nothing here yet</p>
                  <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 300, lineHeight: 1.6 }}>
                    Add an image above and its preview will appear here.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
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
            {tool.slug === "image-converter" && (
              <Field
                label="Convert to"
                hint={
                  convertFormat === "jpeg" && source && (source.mime === "image/png" || source.mime === "image/webp")
                    ? "JPG has no transparency — transparent areas become white."
                    : convertFormat === "png"
                      ? "Lossless · keeps transparency."
                      : convertFormat === "webp"
                        ? "Modern format · keeps transparency."
                        : undefined
                }
              >
                <Segmented
                  label="Output format"
                  options={["JPG", "PNG", "WEBP"]}
                  value={fmtLabel(convertFormat)}
                  onChange={(v) => {
                    invalidateResult();
                    setConvertFormat(v === "JPG" ? "jpeg" : v === "PNG" ? "png" : "webp");
                  }}
                />
              </Field>
            )}

            {tool.slug === "image-compressor" && (
              <>
                <Field label="Output format">
                  <Segmented
                    label="Output format"
                    options={["JPG", "WEBP", "PNG"]}
                    value={fmtLabel(compressFormat)}
                    onChange={(v) => {
                      invalidateResult();
                      setCompressFormat(v === "JPG" ? "jpeg" : v === "WEBP" ? "webp" : "png");
                    }}
                  />
                </Field>
                {compressFormat === "png" ? (
                  <Field label="Quality" hint="PNG is lossless — the quality slider doesn’t apply. Size depends on the pixels themselves.">
                    <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
                      Lossless only. For a smaller file, pick JPG or WEBP above.
                    </p>
                  </Field>
                ) : (
                  <Field label={`Quality — ${quality}`} hint="Around 80–85 is the sweet spot — much smaller, visually identical.">
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={quality}
                      onChange={(e) => {
                        invalidateResult();
                        setQuality(Number(e.target.value));
                      }}
                      aria-label="Compression quality"
                      style={{ width: "100%", accentColor: "var(--blue)" }}
                    />
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--faint)", marginTop: 4 }}>
                      <span>Smaller file</span>
                      <span>Best quality</span>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                      {QUALITY_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          onClick={() => {
                            invalidateResult();
                            setQuality(p.value);
                          }}
                          aria-pressed={quality === p.value}
                          style={{
                            fontSize: 12.5,
                            fontWeight: 620,
                            border: `1px solid ${quality === p.value ? "var(--ink)" : "var(--line-2)"}`,
                            borderRadius: 999,
                            padding: "7px 13px",
                            background: quality === p.value ? "var(--ink)" : "var(--surface)",
                            color: quality === p.value ? "#fff" : "var(--ink-2)",
                          }}
                        >
                          {p.label} · {p.value}%
                        </button>
                      ))}
                    </div>
                  </Field>
                )}
              </>
            )}

            {tool.slug === "image-resizer" && (
              <>
                <Field label="New dimensions (px)">
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <input
                      style={inputStyle}
                      value={resWidth}
                      inputMode="numeric"
                      onChange={(e) => onWidth(e.target.value)}
                      aria-label="Width in pixels"
                      aria-invalid={!!resDimError}
                    />
                    <span style={{ color: "var(--faint)", fontWeight: 700 }}>×</span>
                    <input
                      style={inputStyle}
                      value={resHeight}
                      inputMode="numeric"
                      onChange={(e) => onHeight(e.target.value)}
                      aria-label="Height in pixels"
                      aria-invalid={!!resDimError}
                    />
                  </div>
                  {source && (
                    <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 9 }}>
                      Original: {source.width} × {source.height}px
                    </p>
                  )}
                  {resDimError && (
                    <p role="alert" style={{ fontSize: 13, color: "#b3261e", marginTop: 9 }}>{resDimError}</p>
                  )}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                    {RESIZE_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        onClick={() => applyPreset(p.width, p.height)}
                        style={{ fontSize: 12.5, fontWeight: 620, border: "1px solid var(--line-2)", borderRadius: 999, padding: "7px 13px", background: "var(--surface)" }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Aspect ratio">
                  <button
                    role="switch"
                    aria-checked={lockRatio}
                    onClick={() => {
                      invalidateResult();
                      setLockRatio((v) => !v);
                    }}
                    style={{ display: "flex", alignItems: "center", gap: 11, fontSize: 14, fontWeight: 600 }}
                  >
                    <span style={{ width: 48, height: 27, borderRadius: 999, background: lockRatio ? "var(--blue)" : "var(--line-2)", position: "relative", transition: "background .3s" }}>
                      <motion.span animate={{ x: lockRatio ? 22 : 3 }} transition={{ type: "spring", stiffness: 500, damping: 32 }} style={{ position: "absolute", top: 3, left: 0, width: 21, height: 21, borderRadius: 999, background: "#fff" }} />
                    </span>
                    Lock aspect ratio
                  </button>
                </Field>
                <Field
                  label="Output format"
                  hint={
                    resizeFormatSel === "JPG"
                      ? "JPG has no transparency — transparent areas become white."
                      : resizeFormatSel === "Original"
                        ? "Same format as your image where possible (GIF/AVIF become PNG)."
                        : undefined
                  }
                >
                  <Segmented
                    label="Output format"
                    options={["Original", "JPG", "PNG", "WEBP"]}
                    value={resizeFormatSel}
                    onChange={(v) => {
                      invalidateResult();
                      setResizeFormatSel(v);
                    }}
                  />
                </Field>
              </>
            )}
          </div>

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4 }}>
            <Magnetic>
              <button
                type="button"
                onClick={run}
                disabled={!source || processing || !!resDimError}
                className="btn btn-blue"
                style={{ width: "100%", padding: "16px 24px" }}
              >
                {processing && <Loader2 size={17} style={{ animation: "spin 1s linear infinite" }} />}
                {actionLabel}
              </button>
            </Magnetic>
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", marginTop: 12, lineHeight: 1.6 }}>
              Runs entirely in your browser — nothing is uploaded.
            </p>
          </div>
        </motion.section>
      </div>
    </main>
  );
}
