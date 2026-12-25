"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotionSafe } from "../animations/useReducedMotionSafe";
import Link from "next/link";
import { useEffect, useState } from "react";
import Logo from "./Logo";
import Magnetic from "../animations/Magnetic";
import { ArrowUpRight } from "lucide-react";

/** Landing navbar + curved mobile menu.
 *  Adapted from curved-menu / awwwards-landing-page Header:
 *  - `menuSlide` variant (panel slides in with ease [0.76,0,0.24,1])
 *  - `slide` variant (staggered x-offset links)
 *  - `Curve` SVG path that morphs its quadratic edge on open/close.
 *  Reduced to mobile use here; desktop uses a quiet inline nav. */

const LINKS = [
  { label: "Tools", href: "/#tools" },
  { label: "How it works", href: "/#how" },
  { label: "Pricing", href: "/#pricing" },
  { label: "FAQ", href: "/#faq" },
];

const menuSlide = {
  initial: { x: "calc(100% + 120px)" },
  enter: { x: "0", transition: { duration: 0.7, ease: [0.76, 0, 0.24, 1] as const } },
  exit: { x: "calc(100% + 120px)", transition: { duration: 0.7, ease: [0.76, 0, 0.24, 1] as const } },
};
const slide = {
  initial: { x: 70, opacity: 0 },
  enter: (i: number) => ({
    x: 0,
    opacity: 1,
    transition: { duration: 0.65, ease: [0.76, 0, 0.24, 1] as const, delay: 0.08 * i },
 }),
  exit: (i: number) => ({
    x: 70,
    opacity: 0,
    transition: { duration: 0.45, ease: [0.76, 0, 0.24, 1] as const, delay: 0.05 * i },
 }),
};

function CurveEdge() {
  const [h, setH] = useState(800);
  useEffect(() => {
    const set = () => setH(window.innerHeight);
    set();
    window.addEventListener("resize", set);
    return () => window.removeEventListener("resize", set);
 }, []);
  const curve = {
    initial: {
      d: `M100 0 L200 0 L200 ${h} L100 ${h} Q-80 ${h / 2} 100 0`,
   },
    enter: {
      d: `M100 0 L200 0 L200 ${h} L100 ${h} Q100 ${h / 2} 100 0`,
      transition: { duration: 0.9, ease: [0.76, 0, 0.24, 1] as const },
   },
    exit: {
      d: `M100 0 L200 0 L200 ${h} L100 ${h} Q-80 ${h / 2} 100 0`,
      transition: { duration: 0.7, ease: [0.76, 0, 0.24, 1] as const },
   },
 };
  return (
    <svg viewBox={`0 0 200 ${h}`} preserveAspectRatio="none" aria-hidden
      style={{ position: "absolute", left: -100, top: 0, height: "100%", width: 200, fill: "#111318" }}>
      <motion.path variants={curve} initial="initial" animate="enter" exit="exit" />
    </svg>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const reduce = useReducedMotionSafe();

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
 }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
   };
 }, [open]);

  return (
    <>
      <header
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          background: scrolled ? "rgba(250,249,246,.82)" : "transparent",
          backdropFilter: scrolled ? "blur(14px)" : "none",
          WebkitBackdropFilter: scrolled ? "blur(14px)" : "none",
          borderBottom: scrolled ? "1px solid var(--line)" : "1px solid transparent",
          transition: "background .35s, border-color .35s",
       }}
      >
        <div
          className="wrap"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 72 }}
        >
          <Link href="/" aria-label="FileFlow home">
            <Logo />
          </Link>

          <nav aria-label="Product" className="desk-nav" style={{ display: "flex", gap: 6 }}>
            {LINKS.map((l) => (
              <Link
                key={l.label}
                href={l.href}
                style={{
                  fontSize: 14.5,
                  fontWeight: 550,
                  padding: "9px 15px",
                  borderRadius: 999,
                  color: "var(--ink-2)",
                  transition: "background .25s, color .25s",
               }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "rgba(17,19,24,.06)";
                  e.currentTarget.style.color = "var(--ink)";
               }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.color = "var(--ink-2)";
               }}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link
              href="/login"
              className="desk-nav"
              style={{ fontSize: 14.5, fontWeight: 600, padding: "10px 14px", color: "var(--ink-2)" }}
            >
              Sign in
            </Link>
            <span className="desk-nav" style={{ display: "inline-flex" }}>
              <Magnetic>
                <Link href="/signup" className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14 }}>
                  Get started <ArrowUpRight size={16} />
                </Link>
              </Magnetic>
            </span>
            <button
              className="burger"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              style={{
                width: 44,
                height: 44,
                borderRadius: 999,
                background: "var(--ink)",
                display: open || reduce ? "none" : "none",
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "column",
                gap: 5,
             }}
              id="burgerBtn"
            >
              <span style={{ width: 18, height: 2, background: "#fff", borderRadius: 2 }} />
              <span style={{ width: 18, height: 2, background: "#fff", borderRadius: 2 }} />
            </button>
          </div>
        </div>
        <style>{`@media (max-width: 860px){ .desk-nav{display:none !important} #burgerBtn{display:inline-flex !important} }`}</style>
      </header>

      <AnimatePresence mode="wait">
        {open && (
          <motion.div
            variants={menuSlide}
            initial="initial"
            animate="enter"
            exit="exit"
            style={{
              position: "fixed",
              top: 0,
              right: 0,
              height: "100dvh",
              width: "min(88vw, 400px)",
              background: "#111318",
              color: "#fff",
              zIndex: 99,
           }}
          >
            <CurveEdge />
            <div style={{ padding: "110px 40px 40px", position: "relative" }}>
              <p style={{ fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase", color: "#8a8f9a", marginBottom: 26 }}>
                Navigation
              </p>
              <nav aria-label="Mobile">
                {[...LINKS, { label: "Open dashboard", href: "/app" }].map((l, i) => (
                  <div key={l.label} style={{ overflow: "hidden", marginBottom: 6 }}>
                    <motion.div custom={i} variants={slide} initial="initial" animate="enter" exit="exit">
                      <Link
                        href={l.href}
                        onClick={() => setOpen(false)}
                        className="font-display"
                        style={{ fontSize: 34, fontWeight: 650, letterSpacing: "-0.02em", display: "inline-block", padding: "6px 0" }}
                      >
                        {l.label}
                      </Link>
                    </motion.div>
                  </div>
                ))}
              </nav>
              <motion.div
                custom={5}
                variants={slide}
                initial="initial"
                animate="enter"
                exit="exit"
                style={{ display: "flex", gap: 12, marginTop: 30 }}
              >
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="btn"
                  style={{ flex: 1, border: "1px solid rgba(255,255,255,.30)", color: "#fff" }}
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setOpen(false)}
                  className="btn btn-blue"
                  style={{ flex: 1 }}
                >
                  Get started <ArrowUpRight size={16} />
                </Link>
              </motion.div>
              <motion.p
                custom={6}
                variants={slide}
                initial="initial"
                animate="enter"
                exit="exit"
                style={{ marginTop: 44, fontSize: 13.5, color: "#8a8f9a", lineHeight: 1.7 }}
              >
                Every file. One simple workflow.
                <br />
                <span style={{ color: "#fff" }}>Convert · Compress · Organize</span>
              </motion.p>
              <Link
                href="/app"
                onClick={() => setOpen(false)}
                className="btn btn-blue"
                style={{ marginTop: 26 }}
              >
                Open FileFlow <ArrowUpRight size={16} />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
