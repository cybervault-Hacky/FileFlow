"use client";
import { motion, useScroll, useSpring, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowUpRight, Check, Minus, Plus, ShieldCheck, Zap, LayoutGrid } from "lucide-react";
import Reveal from "../animations/Reveal";
import Magnetic from "../animations/Magnetic";

/* ---------------- How it works ---------------- */
const STEPS = [
  {
    n: "01",
    title: "Upload your file",
    text: "Drag it in, or browse from your device. Images and PDFs up to 50 MB — it never leaves your browser in this preview.",
  },
  {
    n: "02",
    title: "Choose your tool",
    text: "Convert, compress, resize, merge or split. Every setting is explained in plain language, right where you need it.",
  },
  {
    n: "03",
    title: "Download your result",
    text: "One click and your file is ready — neatly named, correctly sized, and exactly the format you asked for.",
  },
];

export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 45%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });

  return (
    <section id="how" style={{ padding: "120px 0", scrollMarginTop: 80 }}>
      <div className="wrap">
        <Reveal>
          <p className="eyebrow">How it works</p>
        </Reveal>
        <Reveal delay={0.08}>
          <h2
            className="font-display"
            style={{ fontSize: "clamp(36px,4.6vw,58px)", fontWeight: 730, letterSpacing: "-0.04em", marginTop: 18, lineHeight: 1.04 }}
          >
            Three steps, <span className="font-serif-i" style={{ color: "var(--blue)" }}>thirty</span> seconds.
          </h2>
        </Reveal>

        <div ref={ref} style={{ position: "relative", marginTop: 64 }}>
          <div
            aria-hidden
            style={{ position: "absolute", left: 0, right: 0, top: 27, height: 2, background: "var(--line)" }}
          />
          <motion.div
            aria-hidden
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 27,
              height: 2,
              background: "var(--blue)",
              scaleX: progress,
              transformOrigin: "left",
            }}
          />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,280px),1fr))", gap: 36 }}>
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 0.12}>
                <div>
                  <span
                    className="font-display"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 56,
                      height: 56,
                      borderRadius: 999,
                      background: i === 1 ? "var(--blue)" : "var(--surface)",
                      color: i === 1 ? "#fff" : "var(--ink)",
                      border: "1px solid var(--line)",
                      fontSize: 15,
                      fontWeight: 700,
                      position: "relative",
                      zIndex: 1,
                    }}
                  >
                    {s.n}
                  </span>
                  <h3 className="font-display" style={{ fontSize: 23, fontWeight: 700, letterSpacing: "-0.02em", marginTop: 22 }}>
                    {s.title}
                  </h3>
                  <p style={{ fontSize: 15.5, lineHeight: 1.7, color: "var(--ink-2)", marginTop: 10, maxWidth: 340 }}>
                    {s.text}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Why + formats ---------------- */
const WHY = [
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Files are processed for your task and never held hostage in an account you didn't mean to create.",
  },
  {
    icon: Zap,
    title: "Fast, not flashy",
    text: "No fifty-step wizards. Drop a file, pick a setting, download — the whole flow is built around one screen.",
  },
  {
    icon: LayoutGrid,
    title: "One workspace",
    text: "Every tool lives in the same calm interface, so the next file never means learning a new website.",
  },
];

const FORMATS = ["PNG", "JPG", "JPEG", "WEBP", "AVIF", "GIF", "SVG", "HEIC", "PDF", "TIFF", "BMP"];

export function WhyAndFormats() {
  return (
    <section style={{ background: "var(--ink)", color: "#fff", padding: "110px 0 0", overflow: "hidden" }}>
      <div className="wrap">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 48 }}>
          <Reveal>
            <div>
              <p className="eyebrow" style={{ color: "#9aa0ad" }}>Why FileFlow</p>
              <h2
                className="font-display"
                style={{ fontSize: "clamp(34px,4.4vw,54px)", fontWeight: 730, letterSpacing: "-0.04em", lineHeight: 1.05, marginTop: 18 }}
              >
                Built like a tool,<br />
                <span className="font-serif-i" style={{ color: "#7ea2ff" }}>finished</span> like a product.
              </h2>
              <Link href="/app" className="btn btn-blue" style={{ marginTop: 30 }}>
                See the dashboard <ArrowUpRight size={17} />
              </Link>
            </div>
          </Reveal>
          <div style={{ display: "grid", gap: 0 }}>
            {WHY.map((w, i) => {
              const Icon = w.icon;
              return (
                <Reveal key={w.title} delay={i * 0.1}>
                  <div
                    style={{
                      display: "flex",
                      gap: 18,
                      padding: "24px 0",
                      borderTop: "1px solid rgba(255,255,255,.14)",
                    }}
                  >
                    <span
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 14,
                        background: "rgba(255,255,255,.08)",
                        border: "1px solid rgba(255,255,255,.14)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        color: "#7ea2ff",
                      }}
                    >
                      <Icon size={21} />
                    </span>
                    <div>
                      <h3 className="font-display" style={{ fontSize: 19, fontWeight: 680, letterSpacing: "-0.015em" }}>
                        {w.title}
                      </h3>
                      <p style={{ fontSize: 15, lineHeight: 1.65, color: "#a7adb8", marginTop: 6, maxWidth: 460 }}>{w.text}</p>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </div>

      {/* format marquee — borrowed rhythm from smooth-parallax-scroll columns,
          flattened into a continuous strip */}
      <div
        aria-hidden
        style={{
          marginTop: 84,
          borderTop: "1px solid rgba(255,255,255,.14)",
          padding: "26px 0",
          overflow: "hidden",
          maskImage: "linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)",
        }}
      >
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <div key={copy} style={{ display: "flex", gap: 56, paddingRight: 56, alignItems: "center" }}>
              {FORMATS.map((f) => (
                <span key={`${copy}-${f}`} style={{ display: "inline-flex", alignItems: "center", gap: 56 }}>
                  <span className="font-display" style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.01em", color: "rgba(255,255,255,.85)" }}>
                    {f}
                  </span>
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: "var(--blue)" }} />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <p style={{ textAlign: "center", fontSize: 13, color: "#8a8f9a", padding: "0 20px 30px" }}>
        Supported formats — and the list grows with every phase.
      </p>
    </section>
  );
}

/* ---------------- Pricing ---------------- */
const PLANS = [
  {
    name: "Starter",
    price: "$0",
    per: "forever",
    blurb: "For everyday one-off files.",
    features: ["All 6 tools", "Files up to 50 MB", "Standard processing speed"],
    cta: "Start free",
    highlight: false,
  },
  {
    name: "Pro",
    price: "$8",
    per: "per month",
    blurb: "For people who live in files.",
    features: ["Files up to 500 MB", "Priority processing", "Batch tasks & saved presets", "Recent-file history"],
    cta: "Go Pro",
    highlight: true,
  },
  {
    name: "Team",
    price: "$24",
    per: "per seat / month",
    blurb: "Shared workflows for small teams.",
    features: ["Everything in Pro", "Shared workspace", "Admin controls", "Priority support"],
    cta: "Talk to us",
    highlight: false,
  },
];

export function Pricing() {
  return (
    <section id="pricing" style={{ padding: "120px 0", scrollMarginTop: 80 }}>
      <div className="wrap">
        <Reveal>
          <p className="eyebrow">Pricing preview</p>
        </Reveal>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24, flexWrap: "wrap", marginTop: 18 }}>
          <Reveal delay={0.08}>
            <h2 className="font-display" style={{ fontSize: "clamp(36px,4.6vw,58px)", fontWeight: 730, letterSpacing: "-0.04em", lineHeight: 1.04 }}>
              Simple pricing,<br />no <span className="font-serif-i" style={{ color: "var(--blue)" }}>surprises</span>.
            </h2>
          </Reveal>
          <Reveal delay={0.16}>
            <p style={{ fontSize: 15.5, color: "var(--muted)", maxWidth: 320, lineHeight: 1.65 }}>
              Phase 1 shows the intended plans. Billing arrives with Phase 2 — nothing is charged today.
            </p>
          </Reveal>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,290px),1fr))", gap: 20, marginTop: 52 }}>
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.1}>
              <article
                style={{
                  height: "100%",
                  background: p.highlight ? "var(--ink)" : "var(--surface)",
                  color: p.highlight ? "#fff" : "var(--ink)",
                  border: p.highlight ? "1px solid var(--ink)" : "1px solid var(--line)",
                  borderRadius: 26,
                  padding: 30,
                  display: "flex",
                  flexDirection: "column",
                  boxShadow: p.highlight ? "0 36px 70px -30px rgba(17,19,24,.5)" : "0 18px 40px -28px rgba(17,19,24,.25)",
                }}
              >
                {p.highlight && (
                  <span style={{ alignSelf: "flex-start", fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", background: "var(--blue)", color: "#fff", padding: "5px 11px", borderRadius: 999, marginBottom: 16 }}>
                    MOST POPULAR
                  </span>
                )}
                <h3 className="font-display" style={{ fontSize: 19, fontWeight: 700 }}>{p.name}</h3>
                <p style={{ fontSize: 14, color: p.highlight ? "#a7adb8" : "var(--muted)", marginTop: 5 }}>{p.blurb}</p>
                <p style={{ marginTop: 22 }}>
                  <span className="font-display" style={{ fontSize: 46, fontWeight: 750, letterSpacing: "-0.04em" }}>{p.price}</span>{" "}
                  <span style={{ fontSize: 13.5, color: p.highlight ? "#a7adb8" : "var(--muted)" }}>{p.per}</span>
                </p>
                <ul style={{ listStyle: "none", marginTop: 22, display: "grid", gap: 11, flex: 1 }}>
                  {p.features.map((f) => (
                    <li key={f} style={{ display: "flex", gap: 10, fontSize: 14.5, alignItems: "center" }}>
                      <Check size={16} style={{ color: "var(--blue)", flexShrink: 0 }} /> {f}
                    </li>
                  ))}
                </ul>
                <Magnetic className="" >
                  <Link href="/app" className={`btn ${p.highlight ? "btn-blue" : "btn-dark"}`} style={{ marginTop: 28, width: "100%" }}>
                    {p.cta}
                  </Link>
                </Magnetic>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */
const FAQS = [
  {
    q: "Is FileFlow free to use?",
    a: "Yes — the Starter plan covers all six tools for everyday files up to 50 MB. Pro and Team raise the limits and add batch processing when billing launches in a later phase.",
  },
  {
    q: "What happens to my files?",
    a: "In this Phase 1 preview, files never leave your browser — selection is handled entirely with local state. When processing arrives, files will be handled over encrypted connections and removed automatically after your download.",
  },
  {
    q: "Which formats are supported?",
    a: "Images: PNG, JPG, WEBP, AVIF, GIF, SVG and HEIC. Documents: PDF merge and split. The supported-format list on this page shows exactly what's covered.",
  },
  {
    q: "Do I need an account?",
    a: "No account is needed to explore the tools. Accounts, history and saved presets arrive with the next phase — the dashboard you'll see today is the real interface those features will plug into.",
  },
  {
    q: "Can I merge or split large PDFs?",
    a: "Starter supports PDFs up to 50 MB. Pro raises that to 500 MB and adds batch queues for documents that need more room.",
  },
];

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" style={{ padding: "0 0 130px", scrollMarginTop: 90 }}>
      <div className="wrap" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: 48 }}>
        <Reveal>
          <div>
            <p className="eyebrow">Questions</p>
            <h2 className="font-display" style={{ fontSize: "clamp(34px,4.2vw,52px)", fontWeight: 730, letterSpacing: "-0.04em", lineHeight: 1.05, marginTop: 18 }}>
              Asked, <span className="font-serif-i" style={{ color: "var(--blue)" }}>answered</span>.
            </h2>
            <p style={{ fontSize: 15.5, lineHeight: 1.7, color: "var(--muted)", marginTop: 16, maxWidth: 340 }}>
              Something else on your mind? The dashboard is open — every control you see there is the real Phase 1 interface.
            </p>
          </div>
        </Reveal>
        <Reveal delay={0.1}>
          <div style={{ borderTop: "1px solid var(--line)" }}>
            {FAQS.map((f, i) => {
              const isOpen = open === i;
              return (
                <div key={f.q} style={{ borderBottom: "1px solid var(--line)" }}>
                  <button
                    onClick={() => setOpen(isOpen ? -1 : i)}
                    aria-expanded={isOpen}
                    style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, padding: "22px 4px", textAlign: "left", fontSize: 16.5, fontWeight: 620 }}
                  >
                    {f.q}
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        border: "1px solid var(--line-2)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        background: isOpen ? "var(--ink)" : "var(--surface)",
                        color: isOpen ? "#fff" : "var(--ink)",
                        transition: "background .3s, color .3s",
                      }}
                    >
                      {isOpen ? <Minus size={15} /> : <Plus size={15} />}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.45, ease: [0.33, 1, 0.68, 1] }}
                        style={{ overflow: "hidden" }}
                      >
                        <p style={{ fontSize: 15, lineHeight: 1.75, color: "var(--ink-2)", padding: "0 4px 24px", maxWidth: 560 }}>
                          {f.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- Final CTA ---------------- */
export function FinalCta() {
  return (
    <section style={{ padding: "0 0 120px" }}>
      <div className="wrap">
        <Reveal>
          <div
            style={{
              background: "var(--blue)",
              borderRadius: 32,
              padding: "clamp(40px,6vw,80px)",
              textAlign: "center",
              color: "#fff",
              position: "relative",
              overflow: "hidden",
            }}
          >
            <span
              aria-hidden
              className="font-display"
              style={{
                position: "absolute",
                fontSize: "clamp(120px,20vw,240px)",
                fontWeight: 800,
                letterSpacing: "-0.05em",
                color: "rgba(255,255,255,.09)",
                left: "50%",
                top: "50%",
                transform: "translate(-50%,-50%)",
                whiteSpace: "nowrap",
                userSelect: "none",
              }}
            >
              FileFlow
            </span>
            <div style={{ position: "relative" }}>
              <h2
                className="font-display"
                style={{ fontSize: "clamp(36px,5vw,62px)", fontWeight: 740, letterSpacing: "-0.04em", lineHeight: 1.03 }}
              >
                Your next file is<br />already <span className="font-serif-i">waiting</span>.
              </h2>
              <p style={{ fontSize: 17, color: "rgba(255,255,255,.85)", marginTop: 16 }}>
                Open the dashboard and drop a file in — Phase 1 is fully interactive.
              </p>
              <Magnetic>
                <Link href="/app" className="btn" style={{ background: "#fff", color: "var(--ink)", marginTop: 32 }}>
                  Open FileFlow <ArrowUpRight size={17} />
                </Link>
              </Magnetic>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
