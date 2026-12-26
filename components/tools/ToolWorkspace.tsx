"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  FileImage,
  FileText,
  GripVertical,
  ImagePlus,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { toolBySlug, formatBytes, type Tool } from "@/lib/tools";
import Magnetic from "../animations/Magnetic";
import { Segmented, Field } from "./controls";
import ImageWorkspace from "./ImageWorkspace";
import PdfWorkspace from "./PdfWorkspace";
import BulkWorkspace from "./BulkWorkspace";
import EditorWorkspace from "./EditorWorkspace";
import InspectorWorkspace from "./InspectorWorkspace";
import ZipWorkspace from "./ZipWorkspace";
import PdfEditorWorkspace from "./PdfEditorWorkspace";
import WatermarkWorkspace from "./WatermarkWorkspace";
import VideoWorkspace from "./VideoWorkspace";
import OcrWorkspace from "./OcrWorkspace";
import WorkflowWorkspace from "./WorkflowWorkspace";

type Phase = "idle" | "processing" | "preview";

function ConfigPanel({ tool, files }: { tool: Tool; files: PickedFile[] }) {
  const [format, setFormat] = useState(tool.slug === "image-converter" ? "JPG" : "Original");
  const [quality, setQuality] = useState(82);
  const [width, setWidth] = useState("1920");
  const [height, setHeight] = useState("1080");
  const [lockRatio, setLockRatio] = useState(true);
  const [range, setRange] = useState("4–9");
  const [order, setOrder] = useState<string[]>([]);

  useEffect(() => {
    setOrder(files.map((f) => f.id));
  }, [files]);

  const inputStyle = {
    width: "100%",
    border: "1px solid var(--line-2)",
    borderRadius: 12,
    padding: "11px 14px",
    fontSize: 14.5,
    background: "var(--surface)",
    outline: "none",
  } as const;

  return (
    <div>
      {tool.slug === "image-converter" && (
        <>
          <Field label="Convert to">
            <Segmented label="Output format" options={["JPG", "PNG", "WEBP", "AVIF"]} value={format} onChange={setFormat} />
          </Field>
          <Field label="Background (for JPG)">
            <Segmented label="Background" options={["White", "Transparent", "Black"]} value="White" onChange={() => undefined} />
          </Field>
        </>
      )}

      {tool.slug === "image-compressor" && (
        <>
          <Field label={`Quality — ${quality}`} hint="80–85 is the sweet spot.">
            <input
              type="range"
              min={10}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              aria-label="Compression quality"
              style={{ width: "100%", accentColor: "var(--blue)" }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--faint)", marginTop: 4 }}>
              <span>Smaller file</span>
              <span>Best quality</span>
            </div>
          </Field>
          <Field label="Keep metadata">
            <Segmented label="Metadata" options={["Strip metadata", "Keep metadata"]} value="Strip metadata" onChange={() => undefined} />
          </Field>
        </>
      )}

      {tool.slug === "image-resizer" && (
        <>
          <Field label="New dimensions (px)">
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <input style={inputStyle} value={width} inputMode="numeric" onChange={(e) => setWidth(e.target.value)} aria-label="Width in pixels" />
              <span style={{ color: "var(--faint)", fontWeight: 700 }}>×</span>
              <input style={inputStyle} value={height} inputMode="numeric" onChange={(e) => setHeight(e.target.value)} aria-label="Height in pixels" />
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
              {[
                ["1920", "1080"],
                ["1080", "1080"],
                ["800", "600"],
              ].map(([w, h]) => (
                <button
                  key={`${w}x${h}`}
                  onClick={() => {
                    setWidth(w);
                    setHeight(h);
                  }}
                  style={{ fontSize: 12.5, fontWeight: 620, border: "1px solid var(--line-2)", borderRadius: 999, padding: "7px 13px", background: "var(--surface)" }}
                >
                  {w} × {h}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Aspect ratio">
            <button
              role="switch"
              aria-checked={lockRatio}
              onClick={() => setLockRatio((v) => !v)}
              style={{ display: "flex", alignItems: "center", gap: 11, fontSize: 14, fontWeight: 600 }}
            >
              <span style={{ width: 48, height: 27, borderRadius: 999, background: lockRatio ? "var(--blue)" : "var(--line-2)", position: "relative", transition: "background .3s" }}>
                <motion.span animate={{ x: lockRatio ? 22 : 3 }} transition={{ type: "spring", stiffness: 500, damping: 32 }} style={{ position: "absolute", top: 3, left: 0, width: 21, height: 21, borderRadius: 999, background: "#fff" }} />
              </span>
              Lock aspect ratio
            </button>
          </Field>
        </>
      )}

      {tool.slug === "pdf-merger" && (
        <Field label="Merge order">
          {files.length ? (
            <div style={{ display: "grid", gap: 8 }}>
              {order.map((id, idx) => {
                const f = files.find((x) => x.id === id);
                if (!f) return null;
                return (
                  <div key={id} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--line)", borderRadius: 13, padding: "10px 13px", background: "var(--surface)" }}>
                    <GripVertical size={16} style={{ color: "var(--faint)" }} />
                    <span className="font-display" style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)", width: 26 }}>{idx + 1}.</span>
                    <span style={{ fontSize: 13.5, fontWeight: 600, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.name}</span>
                    <button
                      aria-label={`Move ${f.name} up`}
                      disabled={idx === 0}
                      onClick={() => setOrder((o) => { const n = [...o]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; return n; })}
                      style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", opacity: idx === 0 ? 0.3 : 1 }}
                    >
                      Up
                    </button>
                    <button
                      aria-label={`Move ${f.name} down`}
                      disabled={idx === order.length - 1}
                      onClick={() => setOrder((o) => { const n = [...o]; [n[idx + 1], n[idx]] = [n[idx], n[idx + 1]]; return n; })}
                      style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", opacity: idx === order.length - 1 ? 0.3 : 1 }}
                    >
                      Down
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
              Add two or more PDFs and they will appear here, ready to reorder.
            </p>
          )}
        </Field>
      )}

      {tool.slug === "pdf-splitter" && (
        <>
          <Field label="Pages to extract" hint="e.g. 1 · 4–9 · 2, 5, 8">
            <input style={inputStyle} value={range} onChange={(e) => setRange(e.target.value)} aria-label="Page range" />
          </Field>
          <Field label="Output">
            <Segmented label="Split output" options={["One PDF", "Separate PDFs"]} value="One PDF" onChange={() => undefined} />
          </Field>
        </>
      )}

      {tool.slug === "file-converter" && (
        <Field label="Or jump straight in">
          <div style={{ display: "flex", gap: 10, fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.6 }}>
            <ImagePlus size={18} style={{ color: "var(--blue)", flexShrink: 0, marginTop: 2 }} />
          </div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 12 }}>
            {["image-converter", "pdf-merger", "image-compressor"].map((s) => (
              <Link key={s} href={`/app/tools/${s}`} style={{ fontSize: 12.5, fontWeight: 620, border: "1px solid var(--line-2)", borderRadius: 999, padding: "7px 13px", background: "var(--surface)", display: "inline-flex", gap: 5, alignItems: "center" }}>
                {toolBySlug(s).title} <ArrowRight size={13} />
              </Link>
            ))}
          </div>
        </Field>
      )}
    </div>
  );
}

function UniversalRouterWorkspace({ slug }: { slug: string }) {
  const tool = toolBySlug(slug);
  const [files, setFiles] = useState<PickedFile[]>([]);

  const handlePick = (newFiles: PickedFile[]) => {
    setFiles((prev) => [...prev, ...newFiles]);
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const reset = () => {
    setFiles([]);
  };

  const getWorkflowSuggestions = (file: PickedFile) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const type = (file.file?.type || file.kind || "").toLowerCase();

    if (type.startsWith("image") || ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif", "heic"].includes(ext)) {
      return {
        category: "Image",
        primary: { title: "Convert format", href: "/app/tools/image-converter", desc: "Convert to JPG, PNG, or WebP" },
        actions: [
          { title: "Compress", href: "/app/tools/image-compressor" },
          { title: "Resize", href: "/app/tools/image-resizer" },
          { title: "In-Browser Editor", href: "/app/tools/image-editor" },
          { title: "Watermark", href: "/app/tools/image-watermark" },
          { title: "Inspect EXIF", href: "/app/tools/file-inspector" },
        ],
      };
    }

    if (type === "application/pdf" || ext === "pdf") {
      return {
        category: "PDF Document",
        primary: { title: "Edit PDF & Text", href: "/app/tools/pdf-editor", desc: "Edit text, reorder, rotate or duplicate pages" },
        actions: [
          { title: "Merge with others", href: "/app/tools/pdf-merger" },
          { title: "Split by pages", href: "/app/tools/pdf-splitter" },
          { title: "Extract text (OCR)", href: "/app/tools/pdf-ocr" },
          { title: "Inspect PDF catalog", href: "/app/tools/file-inspector" },
        ],
      };
    }

    if (type.includes("zip") || ["zip", "gz", "tar", "rar", "7z"].includes(ext)) {
      return {
        category: "Archive",
        primary: { title: "Extract files", href: "/app/tools/zip-extractor", desc: "Safely unpack files with bomb protection" },
        actions: [
          { title: "Create new ZIP", href: "/app/tools/zip-creator" },
          { title: "Inspect byte header", href: "/app/tools/file-inspector" },
        ],
      };
    }

    if (type.startsWith("video/") || ["mp4", "webm", "mov", "mkv"].includes(ext)) {
      return {
        category: "Video",
        primary: { title: "Remove Watermark", href: "/app/tools/video-watermark", desc: "Canvas-based frame cleaner" },
        actions: [
          { title: "Inspect video container", href: "/app/tools/file-inspector" },
        ],
      };
    }

    return {
      category: "Document / Binary",
      primary: { title: "Inspect file details", href: "/app/tools/file-inspector", desc: "View hex bytes, MIME sniffing, and SHA-256" },
      actions: [
        { title: "Compress into ZIP", href: "/app/tools/zip-creator" },
      ],
    };
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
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
        <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 10, maxWidth: 640, lineHeight: 1.6 }}>
          {tool.description}
        </p>
      </motion.div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
          gap: 26,
          marginTop: 34,
          alignItems: "start",
        }}
      >
        <motion.section
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }}
          aria-label="Upload zone"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 26,
            padding: "clamp(22px,3vw,34px)",
            display: "flex",
            flexDirection: "column",
            minHeight: 460,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--faint)" }}>
              {files.length ? `Selected (${files.length})` : "Drop Zone"}
            </span>
            {files.length > 0 && (
              <button
                type="button"
                onClick={reset}
                style={{ fontSize: 12.5, color: "var(--muted)", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}
              >
                Clear all
              </button>
            )}
          </div>

          {!files.length ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <UploadZone onFiles={handlePick} multiple={true} hint="Drop any file — images, PDFs, archives, or video" />
            </div>
          ) : (
            <div style={{ display: "grid", gap: 14 }}>
              {files.map((file) => {
                const sugg = getWorkflowSuggestions(file);
                return (
                  <div
                    key={file.id}
                    style={{
                      border: "1px solid var(--line)",
                      borderRadius: 18,
                      padding: "16px 18px",
                      background: "var(--bg-soft)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {file.name}
                        </p>
                        <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
                          {file.size ? formatBytes(file.size) : "0 B"} · {sugg.category}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(file.id)}
                        aria-label={`Remove ${file.name}`}
                        style={{ background: "none", border: "none", color: "var(--faint)", cursor: "pointer", padding: 4 }}
                      >
                        <X size={15} />
                      </button>
                    </div>

                    <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                      <p style={{ margin: "0 0 8px", fontSize: 11.5, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        Recommended Workflow
                      </p>
                      <Link
                        href={sugg.primary.href}
                        className="btn btn-blue"
                        style={{ width: "100%", padding: "10px 16px", fontSize: 13, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                      >
                        {sugg.primary.title} <ArrowRight size={14} />
                      </Link>
                      <p style={{ margin: "6px 0 0", fontSize: 11.5, color: "var(--muted)", textAlign: "center" }}>
                        {sugg.primary.desc}
                      </p>

                      {sugg.actions.length > 0 && (
                        <div style={{ marginTop: 12 }}>
                          <p style={{ margin: "0 0 6px", fontSize: 11.5, color: "var(--faint)", fontWeight: 600 }}>Other tools for this file:</p>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {sugg.actions.map((act) => (
                              <Link
                                key={act.title}
                                href={act.href}
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  padding: "4px 9px",
                                  borderRadius: 999,
                                  border: "1px solid var(--line)",
                                  background: "var(--surface)",
                                  color: "var(--ink-2)",
                                  textDecoration: "none",
                                }}
                              >
                                {act.title}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              <div style={{ marginTop: 8 }}>
                <UploadZone onFiles={handlePick} multiple={true} hint="Add more files to inspect" />
              </div>
            </div>
          )}
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }}
          aria-label="Tool Directory"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 26,
            padding: "24px clamp(20px,3vw,30px)",
          }}
        >
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 6px" }}>
            All In-Browser Engines
          </p>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 20px", lineHeight: 1.6 }}>
            Direct access to dedicated FileFlow engines. Every tool operates entirely in your browser with zero cloud uploads.
          </p>

          <div style={{ display: "grid", gap: 12 }}>
            {[
              { slug: "image-converter", title: "Image Converter", cat: "Image", desc: "JPG, PNG, WebP with custom quality" },
              { slug: "image-compressor", title: "Image Compressor", cat: "Image", desc: "Byte-reduction search with live preview" },
              { slug: "pdf-merger", title: "PDF Merger", cat: "PDF", desc: "Combine multiple PDFs into one document" },
              { slug: "pdf-splitter", title: "PDF Splitter", cat: "PDF", desc: "Extract specific page ranges or single pages" },
              { slug: "pdf-editor", title: "PDF Text Editor", cat: "PDF", desc: "In-place text editing and page manipulation" },
              { slug: "zip-extractor", title: "ZIP Extractor", cat: "Archive", desc: "Unpack archives locally with bomb protection" },
              { slug: "file-inspector", title: "File Inspector", cat: "Utility", desc: "Inspect MIME sniffing, byte signatures, and EXIF" },
              { slug: "pdf-ocr", title: "PDF OCR", cat: "OCR", desc: "Extract text from scanned documents locally" },
              { slug: "workflow-builder", title: "Workflow Builder", cat: "Automation", desc: "Save and batch-run multi-step image pipelines" },
            ].map((t) => (
              <Link
                key={t.slug}
                href={`/app/tools/${t.slug}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  background: "var(--surface)",
                  textDecoration: "none",
                  color: "inherit",
                  transition: "border-color .2s ease",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 680 }}>{t.title}</span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 6px", borderRadius: 999, background: "var(--bg-soft)", color: "var(--muted)" }}>
                      {t.cat}
                    </span>
                  </div>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--muted)" }}>{t.desc}</p>
                </div>
                <ChevronRight size={16} style={{ color: "var(--faint)" }} />
              </Link>
            ))}
          </div>
        </motion.section>
      </div>
    </main>
  );
}


const IMAGE_SLUGS = new Set(["image-converter", "image-compressor", "image-resizer"]);
const PDF_SLUGS = new Set(["pdf-merger", "pdf-splitter"]);

export default function ToolWorkspace({ slug }: { slug: string }) {
  const tool = toolBySlug(slug);
  if (IMAGE_SLUGS.has(tool.slug)) return <ImageWorkspace tool={tool} />;
  if (PDF_SLUGS.has(tool.slug)) return <PdfWorkspace tool={tool} />;
  if (tool.slug === "bulk-processor") return <BulkWorkspace tool={tool} />;
  if (tool.slug === "image-editor") return <EditorWorkspace tool={tool} />;
  if (tool.slug === "file-inspector") return <InspectorWorkspace tool={tool} />;
  if (tool.slug === "zip-creator" || tool.slug === "zip-extractor") return <ZipWorkspace tool={tool} />;
  if (tool.slug === "pdf-editor") return <PdfEditorWorkspace tool={tool} />;
  if (tool.slug === "image-watermark") return <WatermarkWorkspace tool={tool} />;
  if (tool.slug === "video-watermark") return <VideoWorkspace tool={tool} />;
  if (tool.slug === "pdf-ocr") return <OcrWorkspace tool={tool} />;
  if (tool.slug === "workflow-builder") return <WorkflowWorkspace tool={tool} />;
  return <UniversalRouterWorkspace slug={slug} />;
}
