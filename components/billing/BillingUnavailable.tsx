"use client";
/**
 * Creative 404-style billing-unavailable page (temporary, frontend only).
 *
 * Concept inspired by github.com/olivierlarose/creative-404 — a giant
 * typographic "404" surrounded by floating glass shards. That
 * repository ships no LICENSE file, so none of its code, model or
 * fonts are copied here; this is an original implementation in
 * FileFlow's stack (canvas 2D shard physics + framer-motion, both
 * already present) with no new dependencies.
 *
 * The shards drift, react to the visitor's cursor, and scatter on
 * click. With prefers-reduced-motion they render as one static frame.
 * The canvas is purely decorative (aria-hidden); all meaning is in
 * the semantic copy and real links below. No payment API is called.
 */
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowRight, Gift, ShieldCheck, Sparkles, Wrench } from "lucide-react";

const PALETTE = ["#245BFF", "#8E4EC6", "#38BDF8", "#7EA2FF", "#E8B84B"];

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseVx: number;
  baseVy: number;
  rot: number;
  vr: number;
  size: number;
  verts: Array<{ a: number; r: number }>;
  color: string;
  phase: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function makeShard(w: number, h: number): Shard {
  const vertCount = 3 + Math.floor(Math.random() * 3);
  const verts = Array.from({ length: vertCount }, (_, i) => ({
    a: (i / vertCount) * Math.PI * 2 + Math.random() * 0.7,
    r: 0.55 + Math.random() * 0.65,
  }));
  const baseVx = (Math.random() - 0.5) * 0.35;
  const baseVy = (Math.random() - 0.5) * 0.3;
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    vx: baseVx,
    vy: baseVy,
    baseVx,
    baseVy,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 0.004,
    size: 14 + Math.random() * 44,
    verts,
    color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
    phase: Math.random() * Math.PI * 2,
  };
}

function ShardCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const panel = canvas.parentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    let w = 0;
    let h = 0;
    let shards: Shard[] = [];
    let raf = 0;
    let burst = 0;
    const pointer = { x: -9999, y: -9999 };

    const resize = () => {
      const rect = panel.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(14, Math.min(42, Math.floor((w * h) / 24000)));
      shards = Array.from({ length: count }, () => makeShard(w, h));
      if (reduced) draw(0);
    };

    const drawShard = (s: Shard, t: number) => {
      const bobY = reduced ? 0 : Math.sin(t / 1100 + s.phase) * 7;
      ctx.save();
      ctx.translate(s.x, s.y + bobY);
      ctx.rotate(s.rot);
      ctx.beginPath();
      s.verts.forEach((v, i) => {
        const px = Math.cos(v.a) * s.size * v.r;
        const py = Math.sin(v.a) * s.size * v.r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = hexToRgba(s.color, 0.13);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(s.color, 0.55);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // glass highlight facet
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const v0 = s.verts[0];
      ctx.lineTo(Math.cos(v0.a) * s.size * v0.r, Math.sin(v0.a) * s.size * v0.r);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.stroke();
      ctx.restore();
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const s of shards) drawShard(s, t);
    };

    const step = (t: number) => {
      for (const s of shards) {
        // gentle pull back toward its natural drift keeps the field calm
        s.vx += (s.baseVx - s.vx) * 0.02;
        s.vy += (s.baseVy - s.vy) * 0.02;
        // cursor repulsion (+ click burst)
        const dx = s.x - pointer.x;
        const dy = s.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        const radius = 150 + burst * 160;
        if (dist > 0.01 && dist < radius) {
          const force = ((radius - dist) / radius) * (0.55 + burst * 2.4);
          s.vx += (dx / dist) * force;
          s.vy += (dy / dist) * force;
        }
        s.x += s.vx;
        s.y += s.vy;
        s.rot += s.vr;
        const m = s.size * 0.8;
        if (s.x < m) { s.x = m; s.vx = Math.abs(s.vx); }
        if (s.x > w - m) { s.x = w - m; s.vx = -Math.abs(s.vx); }
        if (s.y < m) { s.y = m; s.vy = Math.abs(s.vy); }
        if (s.y > h - m) { s.y = h - m; s.vy = -Math.abs(s.vy); }
      }
      burst *= 0.92;
      draw(t);
      raf = window.requestAnimationFrame(step);
    };

    const localPoint = (e: PointerEvent) => {
      const rect = panel.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
    };
    const onMove = (e: PointerEvent) => localPoint(e);
    const onDown = (e: PointerEvent) => {
      localPoint(e);
      burst = 1;
    };
    const onLeave = () => {
      pointer.x = -9999;
      pointer.y = -9999;
    };

    resize();
    if (!reduced) {
      raf = window.requestAnimationFrame(step);
      panel.addEventListener("pointermove", onMove);
      panel.addEventListener("pointerdown", onDown);
      panel.addEventListener("pointerleave", onLeave);
    }
    window.addEventListener("resize", resize);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      panel.removeEventListener("pointermove", onMove);
      panel.removeEventListener("pointerdown", onDown);
      panel.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, display: "block" }}
    />
  );
}

const REASSURANCES = [
  { icon: Wrench, label: "Free tools keep working" },
  { icon: Gift, label: "Credits & referrals unaffected" },
  { icon: ShieldCheck, label: "No charge was made" },
];

export default function BillingUnavailable() {
  const reduceMotion = useReducedMotion();

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "26px 22px 80px" }}>
      <div
        style={{
          position: "relative",
          overflow: "hidden",
          borderRadius: 32,
          background: "radial-gradient(1100px 520px at 50% -10%, #1d2b52 0%, #111318 55%)",
          boxShadow: "0 40px 90px -30px rgba(17,19,24,.45)",
          minHeight: 620,
        }}
      >
        <div
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(520px 300px at 18% 82%, rgba(142,78,198,.20), transparent 65%), radial-gradient(560px 320px at 85% 15%, rgba(56,189,248,.16), transparent 65%)",
          }}
        />
        <ShardCanvas />

        <div
          style={{
            position: "relative",
            zIndex: 1,
            textAlign: "center",
            padding: "clamp(44px, 7vw, 80px) clamp(20px, 5vw, 56px) clamp(40px, 6vw, 68px)",
            pointerEvents: "none",
          }}
        >
          <motion.p
            initial={{ opacity: 0, y: reduceMotion ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.33, 1, 0.68, 1] }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              margin: 0,
              padding: "7px 16px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,.22)",
              background: "rgba(255,255,255,.06)",
              color: "#BFD4FF",
              fontSize: 11.5,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
            }}
          >
            <Sparkles size={13} /> 404 — Billing Portal Not Found
          </motion.p>

          <motion.div
            aria-hidden
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.92 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: reduceMotion ? 0 : [0, -10, 0],
            }}
            transition={{
              opacity: { duration: 0.6, delay: 0.08 },
              scale: { duration: 0.6, delay: 0.08, ease: [0.33, 1, 0.68, 1] },
              y: reduceMotion ? { duration: 0 } : { duration: 7, repeat: Infinity, ease: "easeInOut", delay: 0.8 },
            }}
            className="font-display"
            style={{
              fontSize: "clamp(120px, 26vw, 240px)",
              lineHeight: 0.95,
              fontWeight: 800,
              letterSpacing: "-0.03em",
              marginTop: 10,
              background: "linear-gradient(180deg,#FFFFFF 20%,#9DB9FF 78%,#245BFF 115%)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              textShadow: "none",
              userSelect: "none",
            }}
          >
            404
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.22, ease: [0.33, 1, 0.68, 1] }}
            className="font-display"
            style={{
              fontSize: "clamp(26px, 4.2vw, 40px)",
              fontWeight: 700,
              letterSpacing: "-0.02em",
              lineHeight: 1.15,
              color: "#fff",
              margin: "18px auto 0",
              maxWidth: 640,
            }}
          >
            Looks like our payment portal{" "}
            <em style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontWeight: 400 }}>
              hasn’t arrived yet.
            </em>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.34, ease: [0.33, 1, 0.68, 1] }}
            style={{
              fontSize: 15.5,
              lineHeight: 1.7,
              color: "#A7ADB8",
              margin: "16px auto 0",
              maxWidth: 560,
            }}
          >
            We’re preparing the Pro experience and paid upgrades will be available soon.
            You can continue using FileFlow in the meantime — every free tool, your
            credits and your account keep working exactly as they do today.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.46, ease: [0.33, 1, 0.68, 1] }}
            style={{
              display: "flex",
              gap: 12,
              justifyContent: "center",
              flexWrap: "wrap",
              marginTop: 34,
              pointerEvents: "auto",
            }}
          >
            <Link
              href="/app"
              className="btn btn-blue"
              style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "14px 26px", fontSize: 14.5 }}
            >
              Back to Dashboard <ArrowRight size={16} />
            </Link>
            <Link
              href="/app/tools/image-converter"
              className="btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "14px 26px",
                fontSize: 14.5,
                color: "#fff",
                border: "1px solid rgba(255,255,255,.32)",
                background: "rgba(255,255,255,.06)",
              }}
            >
              Explore Free Tools
            </Link>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              flexWrap: "wrap",
              marginTop: 38,
            }}
          >
            {REASSURANCES.map((r) => {
              const Icon = r.icon;
              return (
                <span
                  key={r.label}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "7px 14px",
                    borderRadius: 999,
                    border: "1px solid rgba(255,255,255,.16)",
                    background: "rgba(255,255,255,.05)",
                    color: "#C9D6F2",
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  <Icon size={13} /> {r.label}
                </span>
              );
            })}
          </motion.div>

          <p
            aria-hidden
            style={{ marginTop: 26, fontSize: 12, color: "rgba(255,255,255,.38)" }}
          >
            Psst — the glass shards follow your cursor. Click anywhere to scatter them.
          </p>
        </div>
      </div>
    </div>
  );
}
