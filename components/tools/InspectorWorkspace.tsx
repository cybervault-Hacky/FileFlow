"use client";
/** Universal file inspector: name/type/size, SHA-256, image dimensions +
 *  EXIF, PDF pages+metadata, video duration/dimensions, ZIP contents.
 *  100% local analysis — the file is never uploaded. Signed-in Free users
 *  go through the normal credit quote (a processing operation); guests
 *  follow the existing free-guest behaviour. */
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Copy, Check, Loader2, ShieldCheck } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { ErrorBanner, SURFACE_CARD, WorkspaceHeader } from "./WorkspaceShell";
import { formatBytes, fileKind } from "@/lib/tools";
import { loadImageInfo } from "@/lib/image/image-validation";
import { decodeImage } from "@/lib/image/image-loader";
import { parseJpegExif, sha256Hex, ORIENTATION_LABELS, type ExifData } from "@/lib/image/metadata";
import { getPdfInfo } from "@/lib/pdf/pdf-validation";
import { readPdfMetadata } from "@/lib/pdf/page-editor";
import { inspectZip, ZipError } from "@/lib/archive/zip";
import { useCreditGate } from "@/components/credits/useCreditGate";
import type { Tool } from "@/lib/tools";

interface ReportRow {
  label: string;
  value: string;
  sensitive?: boolean;
}

interface Report {
  rows: ReportRow[];
  exif: ExifData | null;
}

function extOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

async function probeVideo(file: File): Promise<{ duration: number | null; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const out = { duration: Number.isFinite(video.duration) ? video.duration : null, width: video.videoWidth, height: video.videoHeight };
      URL.revokeObjectURL(url);
      resolve(out);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    video.src = url;
  });
}

async function probeAlpha(file: File): Promise<boolean | null> {
  try {
    const decoded = await decodeImage(file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(64, decoded.width);
      canvas.height = Math.min(64, decoded.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
      return false;
    } finally {
      decoded.close();
    }
  } catch {
    return null;
  }
}

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

export default function InspectorWorkspace({ tool }: { tool: Tool }) {
  const creditGate = useCreditGate();
  const [report, setReport] = useState<Report | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [zoneKey, setZoneKey] = useState(0);
  const runToken = useRef(0);

  const analyze = async (file: File) => {
    const token = ++runToken.current;
    setAnalyzing(true);
    setError(null);
    setReport(null);

    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: file.size,
      outputCount: 1,
    });
    if (creditSession === null) {
      setAnalyzing(false);
      return;
    }
    if ("error" in creditSession) {
      setError(creditSession.error);
      setAnalyzing(false);
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const ext = extOf(file.name);
      const rows: ReportRow[] = [
        { label: "File name", value: file.name },
        { label: "Extension", value: `.${ext || "—"}` },
        { label: "Kind", value: fileKind(file.name) },
        { label: "MIME type", value: file.type || "unknown (browser could not determine)" },
        { label: "Size", value: `${formatBytes(file.size)} (${file.size.toLocaleString()} bytes)` },
      ];

      try {
        rows.push({ label: "SHA-256", value: await sha256Hex(bytes) });
      } catch {
        rows.push({ label: "SHA-256", value: "Unavailable — hashing needs a secure context (https or localhost)" });
      }

      let exif: ExifData | null = null;
      const mime = file.type;
      if (mime.startsWith("image/")) {
        try {
          const info = await loadImageInfo(file);
          rows.push({ label: "Dimensions", value: `${info.width} × ${info.height} px` });
          if (info.width > 0) {
            const mp = (info.width * info.height) / 1e6;
            rows.push({ label: "Megapixels", value: `${mp.toFixed(2)} MP` });
          }
          rows.push({ label: "Decoded format", value: info.mime });
        } catch {
          rows.push({ label: "Dimensions", value: "Could not decode this image in this browser" });
        }
        const alpha = await probeAlpha(file);
        if (alpha !== null) rows.push({ label: "Transparency (alpha)", value: alpha ? "Has transparent pixels" : "Fully opaque" });
        if (mime === "image/jpeg") {
          exif = parseJpegExif(bytes);
          if (exif) {
            if (exif.make || exif.model) rows.push({ label: "Camera", value: [exif.make, exif.model].filter(Boolean).join(" ") });
            if (exif.orientation !== undefined) rows.push({ label: "Orientation", value: ORIENTATION_LABELS[exif.orientation] ?? `EXIF ${exif.orientation}` });
            if (exif.dateTimeOriginal || exif.dateTime) rows.push({ label: "Captured", value: exif.dateTimeOriginal ?? exif.dateTime ?? "" });
            if (exif.exposureTime) rows.push({ label: "Exposure", value: `${exif.exposureTime}s` });
            if (exif.fNumber) rows.push({ label: "Aperture", value: `ƒ/${exif.fNumber}` });
            if (exif.iso !== undefined) rows.push({ label: "ISO", value: String(exif.iso) });
            if (exif.focalLength) rows.push({ label: "Focal length", value: `${exif.focalLength} mm` });
            if (exif.pixelWidth && exif.pixelHeight) rows.push({ label: "EXIF dimensions", value: `${exif.pixelWidth} × ${exif.pixelHeight} px` });
            if (exif.software) rows.push({ label: "Software", value: exif.software });
            if (exif.colorSpace) rows.push({ label: "Colour space", value: exif.colorSpace });
            if (exif.hasGps) {
              const gpsVal =
                exif.gpsLatitude !== undefined && exif.gpsLongitude !== undefined
                  ? `${exif.gpsLatitude.toFixed(5)}, ${exif.gpsLongitude.toFixed(5)}`
                  : "Location data embedded in this file";
              rows.push({ label: "GPS location (embedded)", value: gpsVal, sensitive: true });
            }
          } else {
            rows.push({ label: "EXIF metadata", value: "None found" });
          }
        } else {
          rows.push({ label: "EXIF metadata", value: mime === "image/png" ? "Not read for PNG files (text chunks not parsed)" : "EXIF reading supports JPEG files" });
        }
      } else if (mime === "application/pdf" || ext === "pdf") {
        try {
          const info = await getPdfInfo(file);
          const md = await readPdfMetadata(file);
          rows.push({ label: "Pages", value: String(info.pageCount) });
          rows.push({ label: "First page size", value: `${Math.round(info.firstPageWidth)} × ${Math.round(info.firstPageHeight)} pt` });
          if (md.title) rows.push({ label: "Document title", value: md.title });
          if (md.author) rows.push({ label: "Author", value: md.author });
          if (md.subject) rows.push({ label: "Subject", value: md.subject });
          if (md.keywords) rows.push({ label: "Keywords", value: md.keywords });
          if (md.creator) rows.push({ label: "Creator", value: md.creator });
          if (md.producer) rows.push({ label: "Producer", value: md.producer });
          if (md.creationDate) rows.push({ label: "Created", value: new Date(md.creationDate).toLocaleString() });
          if (md.modificationDate) rows.push({ label: "Modified", value: new Date(md.modificationDate).toLocaleString() });
        } catch {
          rows.push({ label: "PDF contents", value: "Could not be read — it may be encrypted or corrupt" });
        }
      } else if (mime.startsWith("video/")) {
        const v = await probeVideo(file);
        if (v) {
          if (v.duration !== null) rows.push({ label: "Duration", value: fmtDuration(v.duration) });
          if (v.width > 0) rows.push({ label: "Dimensions", value: `${v.width} × ${v.height} px` });
        } else {
          rows.push({ label: "Video metadata", value: "Could not be read by this browser" });
        }
      } else if (mime.startsWith("audio/")) {
        const v = await probeVideo(file);
        if (v?.duration !== null && v?.duration !== undefined) rows.push({ label: "Duration", value: fmtDuration(v.duration) });
      } else if (ext === "zip" || mime === "application/zip" || mime === "application/x-zip-compressed") {
        try {
          const insp = inspectZip(bytes);
          rows.push({ label: "Archive entries", value: String(insp.entries.length) });
          rows.push({ label: "Uncompressed total", value: formatBytes(insp.totalUncompressed) });
          rows.push({ label: "Safety audit", value: insp.blockedCount ? `${insp.blockedCount} entr${insp.blockedCount === 1 ? "y" : "ies"} blocked (unsafe/encrypted/unsupported)` : "Passes FileFlow safety checks" });
        } catch (err) {
          rows.push({ label: "Archive", value: err instanceof ZipError ? err.message : "Could not be read as a ZIP archive" });
        }
      }

      if (token !== runToken.current) return;
      setReport({ rows, exif });
      void creditSession.settle();
    } catch (err) {
      void creditSession.refund();
      if (token !== runToken.current) return;
      setError(err instanceof Error ? err.message : "Analysis failed. Please try another file.");
    } finally {
      if (token === runToken.current) setAnalyzing(false);
    }
  };

  const onFiles = (picked: PickedFile[]) => {
    const f = picked[picked.length - 1]?.file;
    if (f) void analyze(f);
  };

  const copyReport = async () => {
    if (!report) return;
    const text = report.rows.map((r) => `${r.label}: ${r.value}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copying was blocked by the browser — select the report text manually instead.");
    }
  };

  const sensitivePresent = report?.rows.some((r) => r.sensitive);

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker="Any file — inspected locally, never uploaded" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 36, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD}>
          <UploadZone key={zoneKey} hint="Drop any file — image, PDF, video, ZIP… Analysis happens in this tab." multiple={false} disabled={analyzing} onFiles={onFiles} onError={setError} />
          <p style={{ display: "flex", gap: 8, fontSize: 13, color: "var(--muted)", lineHeight: 1.6, margin: "16px 0 0" }}>
            <ShieldCheck size={16} style={{ flex: "none", marginTop: 2, color: "var(--blue)" }} aria-hidden />
            <span>
              The file is read only in your browser to compute this report. Nothing is uploaded, stored, or shared unless you copy the report yourself.
            </span>
          </p>
          {analyzing && (
            <p role="status" style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, color: "var(--muted)", margin: "14px 0 0" }}>
              <Loader2 size={15} className="auth-spin" aria-hidden /> Reading file metadata…
            </p>
          )}
          {report && (
            <button type="button" className="btn btn-ghost" style={{ padding: "10px 18px", fontSize: 13.5, marginTop: 16 }} onClick={resetAll}>
              Inspect another file
            </button>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD} aria-label="Inspection report">
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 6px" }}>Report</p>
          {!report && !analyzing && (
            <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>
              Drop a file on the left and its genuine properties will appear here: size, type, hash, and — where the format carries them — dimensions,
              EXIF camera data, PDF metadata, video length, or archive contents.
            </p>
          )}
          {report && (
            <>
              <dl style={{ margin: 0, display: "grid", gap: 0 }}>
                {report.rows.map((row, i) => (
                  <div
                    key={`${row.label}-${i}`}
                    style={{
                      display: "flex", justifyContent: "space-between", gap: 16, padding: "10px 0",
                      borderTop: i === 0 ? "none" : "1px solid var(--line)",
                      ...(row.sensitive ? { background: "#fffbeb", margin: "0 -10px", padding: "10px", borderRadius: 10 } : {}),
                    }}
                  >
                    <dt style={{ fontSize: 13.5, color: "var(--muted)", fontWeight: 650, flexShrink: 0 }}>{row.label}</dt>
                    <dd style={{ fontSize: 13.5, fontWeight: 600, margin: 0, textAlign: "right", wordBreak: "break-all" }}>{row.value}</dd>
                  </div>
                ))}
              </dl>
              {sensitivePresent && (
                <p style={{ fontSize: 12.5, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 12, padding: "10px 13px", lineHeight: 1.6, margin: "14px 0 0" }}>
                  This file embeds location data. It stays on your device either way — but consider removing it before sharing the file itself.
                </p>
              )}
              <button type="button" className="btn btn-dark" style={{ padding: "11px 20px", fontSize: 14, marginTop: 18 }} onClick={() => void copyReport()}>
                {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied ? "Report copied" : "Copy report"}
              </button>
            </>
          )}
        </motion.section>
      </div>

      <ErrorBanner message={error} />
    </main>
  );

  function resetAll() {
    runToken.current++;
    setReport(null);
    setError(null);
    setAnalyzing(false);
    setZoneKey((k) => k + 1);
  }
}
