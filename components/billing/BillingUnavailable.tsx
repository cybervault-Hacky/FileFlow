"use client";
/**
 * Fullscreen creative-404 page built from the real files of
 * github.com/olivierlarose/creative-404, ported to FileFlow's stack:
 *
 * - components/billing/Scene.tsx  <- reference src/components/Scene.jsx
 *   (orthographic black Canvas, zoom 800; CDN "city" HDR replaced by a
 *   local Lightformer environment — see Scene.tsx)
 * - components/billing/Model.tsx  <- reference src/components/Model.jsx
 *   (drei Float + MeshTransmissionMaterial shards, 3D "404" Text)
 * - public/medias/shards.glb      <- reference public/medias/shards.glb
 *   (byte-for-byte copy, md5 933f805c05134deb26f4eccfb595c7ed)
 * - public/fonts/PPNeueMontreal-Regular.ttf
 *                                 <- reference public/fonts/ (byte-for-byte)
 *
 * The page fills the whole viewport (fixed inset-0, 100dvh) exactly
 * like the reference's `relative h-screen` main — it breaks out of
 * the dashboard card/shell and covers the sidebar. The original
 * canvas-2D shard imitation from the previous iteration is gone.
 *
 * Two modes share this one fullscreen experience:
 * - "billing" (default): payment CTAs land here while paid checkout
 *   is not live yet. Frontend-only detour — no payment API is called,
 *   no order is created, nothing about pricing, plans, credits or
 *   subscriptions changes, and the existing checkout components stay
 *   mounted elsewhere so billing reconnects by pointing the CTAs back.
 * - "not-found": the real global 404 (app/not-found.tsx), keeping the
 *   reference's own "The link is broken" subtitle.
 *
 * Accessibility: the WebGL scene is decorative (aria-hidden); all
 * meaning is carried by the semantic DOM copy and real links on top.
 * A DOM "404" sits behind the canvas, so the page still reads
 * correctly before WebGL mounts or if WebGL is unavailable.
 * prefers-reduced-motion (checked via matchMedia by framer-motion's
 * useReducedMotion) freezes the shard float and every entrance.
 *
 * See components/billing/ATTRIBUTION.md (source + licence note).
 */
import { motion, useReducedMotion } from "framer-motion";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Component, type ReactElement, type ReactNode } from "react";
import { ArrowRight, Gift, ShieldCheck, Sparkles, Wrench } from "lucide-react";

// Loaded client-only (ssr: false), mirroring the reference's own
// `dynamic(() => import(...), { ssr: false })` page. WebGL has no
// server rendering.
const Scene = dynamic(() => import("@/components/billing/Scene"), {
  ssr: false,
  loading: () => null,
});

/** If WebGL/context creation ever fails, keep the DOM fallback 404. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // Deliberately silent: the DOM fallback behind the canvas remains
    // the visible 404. Copy and links below are unaffected.
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export type BillingUnavailableMode = "billing" | "not-found";

const COPY: Record<
  BillingUnavailableMode,
  {
    pill: string;
    subtitle3d: string;
    headingLead: string;
    headingAccent: string;
    body: string;
    reassurances: Array<{ icon: typeof Wrench; label: string }>;
  }
> = {
  billing: {
    pill: "404 — Billing Portal Not Found",
    subtitle3d: "Billing portal not found",
    headingLead: "Looks like our payment portal",
    headingAccent: "hasn’t arrived yet.",
    body: "We’re preparing the Pro experience and paid upgrades will be available soon. You can continue using FileFlow in the meantime — every free tool, your credits and your account keep working exactly as they do today.",
    reassurances: [
      { icon: Wrench, label: "Free tools keep working" },
      { icon: Gift, label: "Credits & referrals unaffected" },
      { icon: ShieldCheck, label: "No charge was made" },
    ],
  },
  "not-found": {
    pill: "404 — Page Not Found",
    subtitle3d: "The link is broken",
    headingLead: "Looks like this page",
    headingAccent: "isn’t here.",
    body: "The link may be broken, or the page may have moved. Everything else in FileFlow is right where you left it — head back to the dashboard, or explore the free tools instead.",
    reassurances: [
      { icon: Wrench, label: "Free tools keep working" },
      { icon: Gift, label: "Credits & referrals unaffected" },
      { icon: ShieldCheck, label: "Your files stay put" },
    ],
  },
};

const srOnly: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

export default function BillingUnavailable({
  mode = "billing",
}: {
  mode?: BillingUnavailableMode;
}): ReactElement {
  const reduceMotion = useReducedMotion();
  const copy = COPY[mode];
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: reduceMotion ? 0 : 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.55, delay, ease: [0.33, 1, 0.68, 1] as const },
  });

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        width: "100vw",
        height: "100dvh",
        background: "#000",
        color: "#fff",
        overflow: "hidden",
      }}
    >
      {/* DOM fallback 404 — visible until WebGL paints, and the whole
          experience if WebGL is unavailable. Covers the canvas centre
          the same way the 3D text does once mounted. */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          paddingTop: "33dvh",
          pointerEvents: "none",
        }}
      >
        <span
          className="font-display"
          style={{
            fontSize: "clamp(110px, 24vw, 230px)",
            lineHeight: 0.95,
            fontWeight: 800,
            letterSpacing: "-0.03em",
            background:
              "linear-gradient(180deg,#FFFFFF 20%,#9DB9FF 78%,#245BFF 115%)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            userSelect: "none",
          }}
        >
          404
        </span>
      </div>

      {/* The real reference scene: fullscreen glass shards + 3D 404. */}
      <div
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <SceneBoundary>
          <Scene subtitle={copy.subtitle3d} reduced={!!reduceMotion} />
        </SceneBoundary>
      </div>

      {/* Readability scrims above the shards, below the copy. */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "linear-gradient(180deg, rgba(0,0,0,.55) 0%, transparent 22%, transparent 46%, rgba(0,0,0,.58) 74%, rgba(0,0,0,.92) 100%)",
        }}
      />

      {/* FileFlow copy layer — pill pinned at the top, the 3D "404"
          breathing in the upper field, message + actions anchored
          to the bottom so nothing collides with the scene. */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          textAlign: "center",
          padding: "110px clamp(20px, 5vw, 56px) clamp(28px, 5dvh, 52px)",
          overflowY: "auto",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: "clamp(18px, 3.5dvh, 34px)",
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
        <motion.p
          {...rise(0)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            margin: 0,
            padding: "7px 16px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,.22)",
            background: "rgba(0,0,0,.42)",
            backdropFilter: "blur(10px)",
            color: "#BFD4FF",
            fontSize: 11.5,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
          }}
        >
          <Sparkles size={13} /> {copy.pill}
        </motion.p>
        </div>

        <span style={srOnly}>404 error. </span>
        <motion.h1
          {...rise(0.12)}
          className="font-display"
          style={{
            fontSize: "clamp(25px, 3.8vw, 38px)",
            fontWeight: 700,
            letterSpacing: "-0.02em",
            lineHeight: 1.2,
            color: "#fff",
            margin: 0,
            maxWidth: 920,
            textShadow: "0 2px 24px rgba(0,0,0,.65)",
          }}
        >
          {copy.headingLead}{" "}
          <em
            style={{
              fontFamily: "var(--font-serif)",
              fontStyle: "italic",
              fontWeight: 400,
            }}
          >
            {copy.headingAccent}
          </em>
        </motion.h1>

        <motion.p
          {...rise(0.24)}
          style={{
            fontSize: 15.5,
            lineHeight: 1.7,
            color: "#C7CDD8",
            margin: "16px auto 0",
            maxWidth: 580,
            textShadow: "0 1px 14px rgba(0,0,0,.8)",
          }}
        >
          {copy.body}
        </motion.p>

        <motion.div
          {...rise(0.36)}
          style={{
            display: "flex",
            gap: 12,
            justifyContent: "center",
            flexWrap: "wrap",
            marginTop: 30,
          }}
        >
          <Link
            href="/app"
            className="btn btn-blue"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "14px 26px",
              fontSize: 14.5,
            }}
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
              background: "rgba(0,0,0,.45)",
              backdropFilter: "blur(10px)",
            }}
          >
            Explore Free Tools
          </Link>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.55 }}
          style={{
            display: "flex",
            gap: 10,
            justifyContent: "center",
            flexWrap: "wrap",
            marginTop: 34,
          }}
        >
          {copy.reassurances.map((r) => {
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
                  background: "rgba(0,0,0,.45)",
                  backdropFilter: "blur(8px)",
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
      </div>
    </div>
  );
}
