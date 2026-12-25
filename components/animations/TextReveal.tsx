"use client";
import { motion } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import type { ReactNode } from "react";

/** Masked line-by-line headline reveal.
 *  Adapted from awwwards-landing-page `Description/animation.js` (slideUp
 *  with per-line delay) and `Landing/animation.js` (y 300 → 0 entrance). */
export default function TextReveal({
  lines,
  delay = 0,
  stagger = 0.12,
  className,
}: {
  lines: ReactNode[];
  delay?: number;
  stagger?: number;
  className?: string;
}) {
  const reduce = useReducedMotionSafe();
  return (
    <span className={className} style={{ display: "block" }}>
      {lines.map((line, i) => (
        <span className="mask-line" key={i}>
          <motion.span
            initial={reduce ? false : { y: "110%" }}
            animate={{ y: "0%" }}
            transition={{
              duration: 1.05,
              delay: delay + i * stagger,
              ease: [0.33, 1, 0.68, 1],
           }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </span>
  );
}
