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
} from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { toolBySlug, type Tool } from "@/lib/tools";
import Magnetic from "../animations/Magnetic";

type Phase = "idle" | "processing" | "preview";

function Segmented({
  options,
  value,
  onChange,
  label,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map((o) => (
        <button
          key={o}
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          style={{
            padding: "9px 15px",
            borderRadius: 999,
            fontSize: 13.5,
            fontWeight: 620,
            border: `1px solid ${value === o ? "var(--ink)" : "var(--line-2)"}`,
            background: value === o ? "var(--ink)" : "var(--surface)",
            color: value === o ? "#fff" : "var(--ink-2)",
            transition: "background .25s, color .25s, border-color .25s",
          }}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div style={{ padding: "18px 0", borderTop: "1px solid var(--line)" }}>
      <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 12 }}>
        {label}
      </p>
      {children}
      {hint && <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 9, lineHeight: 1.55 }}>{hint}</p>}
    </div>
  );
}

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
          <Field label="Convert to" hint="The original file is never modified — Phase 2 will produce a converted copy for download.">
            <Segmented label="Output format" options={["JPG", "PNG", "WEBP", "AVIF"]} value={format} onChange={setFormat} />
          </Field>
          <Field label="Background (for JPG)">
            <Segmented label="Background" options={["White", "Transparent", "Black"]} value="White" onChange={() => undefined} />
          </Field>
        </>
      )}

      {tool.slug === "image-compressor" && (
        <>
          <Field label={`Quality — ${quality}`} hint="Around 80–85 is the sweet spot: visibly smaller, indistinguishable to the eye.">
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
          <Field label="New dimensions (px)" hint="Presets: 1920×1080 for slides, 1080×1080 for social, 800px wide for the web.">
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
        <Field label="Merge order" hint="Drag the grip to feel the ordering interaction — in Phase 2 this order decides the merged document.">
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
          <Field label="Pages to extract" hint="Try “1”, “4–9” or “2, 5, 8”. Anything outside the document is ignored in Phase 2 processing.">
            <input style={inputStyle} value={range} onChange={(e) => setRange(e.target.value)} aria-label="Page range" />
          </Field>
          <Field label="Output">
            <Segmented label="Split output" options={["One PDF", "Separate PDFs"]} value="One PDF" onChange={() => undefined} />
          </Field>
        </>
      )}

      {tool.slug === "file-converter" && (
        <Field label="We’ll suggest a tool" hint="Drop any file: images go to the image tools, PDFs to merge/split, everything else gets a recommendation.">
          <div style={{ display: "flex", gap: 10, fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.6 }}>
            <ImagePlus size={18} style={{ color: "var(--blue)", flexShrink: 0, marginTop: 2 }} />
            <span style={{ flex: 1 }}>…or jump straight in:</span>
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

export default function ToolWorkspace({ slug }: { slug: string }) {
  const tool = toolBySlug(slug);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
  }, []);

  const startPreview = () => {
    setPhase("processing");
    setProgress(0);
    timer.current = window.setInterval(() => {
      setProgress((p) => {
        const next = p + Math.random() * 16 + 6;
        if (next >= 100) {
          if (timer.current) window.clearInterval(timer.current);
          setPhase("preview");
          return 100;
        }
        return next;
      });
    }, 260);
  };

  const reset = () => {
    if (timer.current) window.clearInterval(timer.current);
    setPhase("idle");
    setProgress(0);
  };

  const multiple = tool.slug === "pdf-merger" || tool.slug === "file-converter";
  const accept =
    tool.category === "Image tools"
      ? "image/*,.heic,.avif,.svg"
      : tool.category === "PDF tools"
        ? "application/pdf"
        : undefined;

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {/* breadcrumb */}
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
        <p style={{ fontSize: 16, lineHeight: 1.65, color: "var(--ink-2)", marginTop: 10, maxWidth: 620 }}>{tool.description}</p>
        <p style={{ fontSize: 13, color: "var(--faint)", marginTop: 10 }}>
          {tool.formats} · Phase 1 workspace preview — settings are interactive, processing arrives in Phase 2.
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
        {/* left: upload + preview states */}
        <motion.section
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }}
          aria-label="Files and preview"
        >
          <UploadZone
            multiple={multiple}
            accept={accept}
            hint={
              tool.category === "PDF tools"
                ? "PDF only · stays on your device"
                : tool.category === "Image tools"
                  ? "Images · stays on your device"
                  : "Any file · stays on your device"
            }
            onFiles={(next) => setFiles(next)}
          />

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
              Preview
            </p>

            <AnimatePresence mode="wait">
              {phase === "idle" && (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}
                >
                  <span style={{ width: 64, height: 64, borderRadius: 20, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--faint)" }}>
                    {tool.category === "PDF tools" ? <FileText size={28} /> : <FileImage size={28} />}
                  </span>
                  <p style={{ fontSize: 14.5, fontWeight: 620, marginTop: 16 }}>
                    {files.length ? `${files[0].name}` : "Nothing here yet"}
                  </p>
                  <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 5, maxWidth: 300, lineHeight: 1.6 }}>
                    {files.length
                      ? "Your file is staged locally. Adjust the settings, then run the preview."
                      : "Add a file above and its preview will appear here — locally, in Phase 1."}
                  </p>
                </motion.div>
              )}

              {phase === "processing" && (
                <motion.div
                  key="processing"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  role="status"
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "18px 0" }}
                >
                  <Loader2 size={34} className="spin" style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                  <p style={{ fontSize: 15, fontWeight: 650, marginTop: 16 }}>Preparing preview… {Math.round(progress)}%</p>
                  <div style={{ width: "min(100%,320px)", height: 8, borderRadius: 999, background: "var(--bg-soft)", marginTop: 14, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${progress}%`, background: "var(--blue)", borderRadius: 999, transition: "width .25s ease" }} />
                  </div>
                  <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 12 }}>
                    Demonstrating the processing state only — no file is being converted.
                  </p>
                </motion.div>
              )}

              {phase === "preview" && (
                <motion.div
                  key="preview"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5, ease: [0.33, 1, 0.68, 1] }}
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "10px 0" }}
                >
                  <span style={{ width: 64, height: 64, borderRadius: 999, background: "#e6f6ef", color: "#0b7a52", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    <Check size={30} />
                  </span>
                  <p style={{ fontSize: 16, fontWeight: 680, marginTop: 16 }}>Preview complete</p>
                  <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6, maxWidth: 360, lineHeight: 1.65 }}>
                    This is the result state from Phase 1. No file was converted and nothing was
                    downloaded — real processing ships in Phase 2.
                  </p>
                  <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap", justifyContent: "center" }}>
                    <button type="button" disabled className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14 }} aria-disabled="true">
                      <Download size={16} /> Download — Phase 2
                    </button>
                    <button type="button" onClick={reset} className="btn btn-ghost" style={{ padding: "12px 20px", fontSize: 14 }}>
                      <RotateCcw size={15} /> Start over
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>

        {/* right: configuration */}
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
          <ConfigPanel tool={tool} files={files} />

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4 }}>
            <Magnetic>
              <button
                type="button"
                onClick={startPreview}
                disabled={!files.length || phase === "processing"}
                className="btn btn-blue"
                style={{ width: "100%", padding: "16px 24px" }}
              >
                {phase === "processing" ? "Previewing…" : files.length ? `Preview ${tool.title.toLowerCase()}` : "Add a file to preview"}
              </button>
            </Magnetic>
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", marginTop: 12, lineHeight: 1.6 }}>
              Runs a local state simulation only. FileFlow will not claim a conversion it didn’t perform.
            </p>
          </div>
        </motion.section>
      </div>
    </main>
  );
}
