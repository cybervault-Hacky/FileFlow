"use client";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRef } from "react";
import { ArrowDown, ArrowUpRight, FileImage, FileText, Minimize2, RefreshCw } from "lucide-react";
import TextReveal from "../animations/TextReveal";
import Magnetic from "../animations/Magnetic";
import DistortedGlass from "../animations/DistortedGlass";
import UploadZone from "./UploadZone";

const CHIPS = [
  { label: "PNG → JPG", icon: RefreshCw, bg: "#245BFF", x: "-8%", y: -28, d: 0 },
  { label: "PDF · 12 MB → 2.1 MB", icon: Minimize2, bg: "#0E9F6E", x: "86%", y: 40, d: 0 },
  { label: "merge.pdf", icon: FileText, bg: "#E5484D", x: "-14%", y: 120, d: 0 },
];

export default function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const bigY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 120]);
  const cardY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -50]);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0.25]);

  return (
    <section
      ref={ref}
      style={{ position: "relative", overflow: "hidden", paddingTop: 148, paddingBottom: 90 }}
    >
      {/* backdrop */}
      <div className="grid-bg" aria-hidden style={{ position: "absolute", inset: 0, opacity: 0.55 }} />
      <div
        aria-hidden
        style={{
          position: "absolute",
          top: "-12%",
          right: "-6%",
          width: 620,
          height: 620,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(36,91,255,.16), transparent 65%)",
        }}
      />
      <motion.div
        aria-hidden
        style={{
          y: bigY,
          position: "absolute",
          right: "-1%",
          top: 120,
          fontFamily: "var(--font-display)",
          fontSize: "clamp(120px, 22vw, 300px)",
          fontWeight: 800,
          letterSpacing: "-0.05em",
          lineHeight: 0.8,
          color: "transparent",
          WebkitTextStroke: "1.5px rgba(17,19,24,.10)",
          userSelect: "none",
          pointerEvents: "none",
        }}
      >
        FLOW
      </motion.div>

      <div className="wrap" style={{ position: "relative" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))",
            gap: "clamp(36px,5vw,72px)",
            alignItems: "center",
          }}
        >
          {/* left — editorial headline */}
          <motion.div style={{ opacity: fade }}>
            <motion.p
              className="eyebrow"
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1 }}
            >
              File utilities, redesigned
            </motion.p>
            <h1
              className="font-display"
              style={{
                fontSize: "clamp(52px, 7.2vw, 96px)",
                lineHeight: 0.98,
                fontWeight: 750,
                letterSpacing: "-0.045em",
                marginTop: 22,
              }}
            >
              <TextReveal
                delay={0.25}
                lines={[
                  <>Every file.</>,
                  <>
                    One{" "}
                    <span className="font-serif-i" style={{ color: "var(--blue)", fontSize: "1.06em" }}>
                      simple
                    </span>
                  </>,
                  <>workflow.</>,
                ]}
              />
            </h1>
            <motion.p
              initial={reduce ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.85, ease: [0.33, 1, 0.68, 1] }}
              style={{
                fontSize: 18,
                lineHeight: 1.65,
                color: "var(--ink-2)",
                maxWidth: 460,
                marginTop: 26,
              }}
            >
              Convert, compress and organize your files with tools designed to
              make work effortless.
            </motion.p>
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 1, ease: [0.33, 1, 0.68, 1] }}
              style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 32 }}
            >
              <Magnetic>
                <a href="#upload" className="btn btn-blue">
                  Start with a file <ArrowDown size={17} />
                </a>
              </Magnetic>
              <Magnetic>
                <Link href="/#tools" className="btn btn-ghost">
                  Explore tools <ArrowUpRight size={17} />
                </Link>
              </Magnetic>
            </motion.div>
            <motion.div
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.9, delay: 1.2 }}
              style={{ display: "flex", gap: 26, marginTop: 38, flexWrap: "wrap" }}
            >
              {[
                ["6", "tools in one place"],
                ["50 MB", "max file size"],
                ["0", "sign-up to try"],
              ].map(([n, l]) => (
                <div key={l}>
                  <p className="font-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>
                    {n}
                  </p>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>{l}</p>
                </div>
              ))}
            </motion.div>
          </motion.div>

          {/* right — layered upload composition */}
          <motion.div
            id="upload"
            style={{ y: cardY, position: "relative", scrollMarginTop: 110 }}
            initial={reduce ? false : { opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, delay: 0.55, ease: [0.33, 1, 0.68, 1] }}
          >
            {CHIPS.map((c, i) => {
              const Icon = c.icon;
              return (
                <motion.div
                  key={c.label}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.7, delay: 1.15 + i * 0.15, ease: [0.33, 1, 0.68, 1] }}
                  style={{
                    position: "absolute",
                    left: c.x,
                    top: c.y,
                    zIndex: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    boxShadow: "0 18px 36px -16px rgba(17,19,24,.28)",
                    borderRadius: 999,
                    padding: "9px 15px 9px 10px",
                    fontSize: 13,
                    fontWeight: 650,
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      background: c.bg,
                      color: "#fff",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon size={13} />
                  </span>
                  {c.label}
                </motion.div>
              );
            })}

            <div
              style={{
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 26,
                boxShadow: "0 40px 80px -32px rgba(17,19,24,.28)",
                padding: 22,
                position: "relative",
                zIndex: 2,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <p style={{ fontWeight: 650, fontSize: 15, display: "flex", gap: 8, alignItems: "center" }}>
                  <FileImage size={17} style={{ color: "var(--blue)" }} /> New task
                </p>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "var(--blue)",
                    background: "var(--blue-soft)",
                    padding: "5px 10px",
                    borderRadius: 999,
                  }}
                >
                  PHASE 1 PREVIEW
                </span>
              </div>
              <UploadZone compact hint="Images & PDFs · stays on your device" />
              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <Link href="/app" className="btn btn-dark" style={{ flex: 1, padding: "14px 20px" }}>
                  Open in dashboard
                </Link>
                <Link href="/app/tools/image-converter" className="btn btn-ghost" style={{ padding: "14px 18px" }}>
                  Try a tool
                </Link>
              </div>
            </div>

            {/* distorted-glass lens badge — the one selective glass moment in the hero */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 1.5, ease: [0.33, 1, 0.68, 1] }}
              style={{ position: "absolute", right: "-3%", bottom: -42, zIndex: 4, width: 218 }}
            >
              <DistortedGlass style={{ padding: "15px 18px" }}>
                <p style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", fontWeight: 700, color: "var(--ink-2)" }}>
                  Compressed
                </p>
                <p className="font-display" style={{ fontSize: 24, fontWeight: 750, letterSpacing: "-0.02em", marginTop: 3 }}>
                  4.8 MB <span style={{ color: "var(--blue)", fontSize: 16 }}>→ 0.9 MB</span>
                </p>
                <p style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 2 }}>Quality stays visually identical.</p>
              </DistortedGlass>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
