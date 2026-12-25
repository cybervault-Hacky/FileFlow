"use client";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { useReducedMotionSafe } from "../animations/useReducedMotionSafe";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Archive, ArrowUpRight, Crop, Eraser, FileArchive, FilePen, FileSearch, RefreshCw, Minimize2, Scaling, Layers, Scissors, FolderSync, ScanText, Video, Workflow } from "lucide-react";
import { TOOLS, type Tool } from "@/lib/tools";
import Reveal from "../animations/Reveal";

const ICONS: Record<string, typeof RefreshCw> = {
  "image-converter": RefreshCw,
  "image-compressor": Minimize2,
  "image-resizer": Scaling,
  "pdf-merger": Layers,
  "pdf-splitter": Scissors,
  "file-converter": FolderSync,
  "bulk-processor": Layers,
  "image-editor": Crop,
  "file-inspector": FileSearch,
  "zip-creator": Archive,
  "zip-extractor": FileArchive,
  "pdf-editor": FilePen,
  "image-watermark": Eraser,
  "video-watermark": Video,
  "pdf-ocr": ScanText,
  "workflow-builder": Workflow,
};

/** The approved landing showcase presents the original six tools; the
 *  expansion tools are discovered via the dashboard and SEO pages. */
const SHOWCASE_SLUGS = new Set(["image-converter", "image-compressor", "image-resizer", "pdf-merger", "pdf-splitter", "file-converter"]);

/** Stacking parallax cards.
 *  Adapted from cards-parallax `Card` + `page.js`: a shared scroll progress
 *  scales each card down (`scale = useTransform(progress, range, [1, targetScale])`)
 *  as the next card scrolls over it, with each card `position: sticky` at a
 *  progressively offset `top`. The reference shows photographs; here each
 *  card is a tool with a colour field, a custom icon tile, description and
 *  a working link into the workspace route. */
function ShowcaseCard({
  tool,
  i,
  progress,
  range,
  targetScale,
}: {
  tool: Tool;
  i: number;
  progress: MotionValue<number>;
  range: [number, number];
  targetScale: number;
}) {
  const container = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: container, offset: ["start end", "start start"] });
  const imageScale = useTransform(scrollYProgress, [0, 1], [1.35, 1]);
  const scale = useTransform(progress, range, [1, targetScale]);
  const Icon = ICONS[tool.slug];

  return (
    <div
      ref={container}
      className="showcase-wrap"
      style={{ minHeight: "62vh", display: "flex", alignItems: "flex-start", justifyContent: "center" }}
    >
      <motion.article
        className="showcase-card"
        style={{
          scale,
          top: `calc(96px + ${i * 22}px)`,
          position: "sticky",
          width: "100%",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 28,
          overflow: "hidden",
          boxShadow: "0 30px 60px -30px rgba(17,19,24,.30)",
          transformOrigin: "top",
       }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))",
         }}
        >
          <div style={{ padding: "clamp(28px,4vw,48px)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                className="font-display"
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: "var(--muted)",
                  border: "1px solid var(--line)",
                  borderRadius: 999,
                  padding: "5px 11px",
               }}
              >
                {String(i + 1).padStart(2, "0")} — {tool.category}
              </span>
              <span style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 600 }}>{tool.formats}</span>
            </div>
            <h3
              className="font-display"
              style={{ fontSize: "clamp(30px,3.6vw,44px)", fontWeight: 720, letterSpacing: "-0.035em", marginTop: 20, lineHeight: 1.05 }}
            >
              {tool.title}
            </h3>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: "var(--ink-2)", marginTop: 14, maxWidth: 440 }}>
              {tool.description}
            </p>
            <Link
              href={`/app/tools/${tool.slug}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                marginTop: 26,
                fontWeight: 650,
                fontSize: 15,
                color: "var(--blue)",
             }}
            >
              Open workspace
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  background: "var(--blue-soft)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
               }}
              >
                <ArrowUpRight size={16} />
              </span>
            </Link>
          </div>

          <div
            style={{
              background: `linear-gradient(140deg, ${tool.accent}, ${tool.accent}cc 55%, #111318)`,
              minHeight: 240,
              position: "relative",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
           }}
          >
            <motion.div style={{ scale: imageScale, textAlign: "center" }}>
              <span
                style={{
                  display: "inline-flex",
                  width: 118,
                  height: 118,
                  borderRadius: 34,
                  background: "rgba(255,255,255,.16)",
                  border: "1px solid rgba(255,255,255,.35)",
                  backdropFilter: "blur(6px)",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fff",
               }}
              >
                <Icon size={52} strokeWidth={1.4} />
              </span>
              <p
                className="font-display"
                style={{
                  color: "#fff",
                  fontSize: 21,
                  fontWeight: 700,
                  letterSpacing: "-0.01em",
                  marginTop: 18,
               }}
              >
                {tool.chip}
              </p>
              <p style={{ color: "rgba(255,255,255,.75)", fontSize: 13.5, marginTop: 4 }}>{tool.short}</p>
            </motion.div>
            <span
              aria-hidden
              style={{
                position: "absolute",
                fontFamily: "var(--font-display)",
                fontSize: 190,
                fontWeight: 800,
                color: "rgba(255,255,255,.08)",
                right: -14,
                bottom: -52,
                lineHeight: 1,
                letterSpacing: "-0.05em",
                userSelect: "none",
             }}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
          </div>
        </div>
      </motion.article>
    </div>
  );
}

export default function ToolsShowcase() {
  const container = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 860px)");
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
 }, []);
  const { scrollYProgress } = useScroll({
    target: container,
    offset: ["start start", "end end"],
 });

  return (
    <section id="tools" style={{ padding: "110px 0 40px", scrollMarginTop: 80 }}>
      <div className="wrap">
        <Reveal>
          <p className="eyebrow">The toolbox</p>
        </Reveal>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 24,
            flexWrap: "wrap",
            marginTop: 18,
         }}
        >
          <Reveal delay={0.08}>
            <h2
              className="font-display"
              style={{ fontSize: "clamp(38px,5vw,64px)", fontWeight: 730, letterSpacing: "-0.04em", lineHeight: 1.02, maxWidth: 620 }}
            >
              Six tools. <span className="font-serif-i" style={{ color: "var(--blue)" }}>Zero</span> friction.
            </h2>
          </Reveal>
          <Reveal delay={0.16}>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: "var(--ink-2)", maxWidth: 340 }}>
              Six tools, one calm workspace.
            </p>
          </Reveal>
        </div>

        <div ref={container} style={{ marginTop: 56 }}>
          {TOOLS.filter((t) => SHOWCASE_SLUGS.has(t.slug)).map((tool, i, showcaseTools) => {
            const targetScale = reduce || compact ? 1 : 1 - (showcaseTools.length - i) * 0.045;
            return (
              <ShowcaseCard
                key={tool.slug}
                tool={tool}
                i={i}
                progress={scrollYProgress}
                range={[i / showcaseTools.length, 1]}
                targetScale={targetScale}
              />
            );
         })}
        </div>
      </div>
    </section>
  );
}
