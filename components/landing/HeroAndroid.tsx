"use client";
import { motion, useScroll, useTransform } from "framer-motion";
import { useReducedMotionSafe } from "../animations/useReducedMotionSafe";
import Link from "next/link";
import { useRef } from "react";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import TextReveal from "../animations/TextReveal";
import Magnetic from "../animations/Magnetic";
import Spotlight from "../animations/Spotlight";

export default function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const bigY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 120]);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0.25]);

  return (
    <section
      className="hero-sec hero-android"
      ref={ref}
      style={{ position: "relative", overflow: "hidden", paddingTop: 148, paddingBottom: 112 }}
    >
      {/* backdrop — quiet off-white grid, ghost lettering only */}
      <div className="grid-bg" aria-hidden style={{ position: "absolute", inset: 0, opacity: 0.55 }} />
      <motion.div
        aria-hidden
        style={{
          y: bigY,
          position: "absolute",
          right: "-1%",
          top: 110,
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

      {/* ambient spotlight — additive layer between backdrop and content */}
      <Spotlight />

      <div className="wrap" style={{ position: "relative" }}>
        <motion.div style={{ opacity: fade, maxWidth: 860 }}>
          <motion.p
            className="eyebrow"
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1 }}
          >
            FILE UTILITIES, REDESIGNED
          </motion.p>
          <h1
            className="font-display"
            style={{
              fontSize: "clamp(46px, 7.6vw, 106px)",
              lineHeight: 0.98,
              fontWeight: 750,
              letterSpacing: "-0.045em",
              marginTop: 26,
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
              fontSize: 19,
              lineHeight: 1.65,
              color: "var(--ink-2)",
              maxWidth: 470,
              marginTop: 30,
            }}
          >
            Convert, compress and organize your files — effortlessly.
          </motion.p>
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 1, ease: [0.33, 1, 0.68, 1] }}
            style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 38 }}
          >
            <Magnetic>
              <Link href="/app" className="btn btn-blue btn-shimmer">
                Start with a file <ArrowDown size={17} />
              </Link>
            </Magnetic>
            <Magnetic>
              <Link href="/#tools" className="btn btn-ghost">
                Explore tools <ArrowUpRight size={17} />
              </Link>
            </Magnetic>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
