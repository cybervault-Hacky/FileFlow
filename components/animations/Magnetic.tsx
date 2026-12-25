"use client";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import { useRef, type ReactNode, type MouseEvent } from "react";

/** Magnetic hover wrapper.
 *  Adapted from awwwards-landing-page `common/Magnetic` (GSAP quickTo with
 *  elastic.out release). Re-implemented with Framer Motion springs so the
 *  project does not need GSAP for a single interaction; stiffness/damping
 *  tuned to approximate the elastic ease without overshoot. */
export default function Magnetic({
  children,
  strength = 0.35,
  className,
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 160, damping: 14, mass: 0.35 });
  const sy = useSpring(y, { stiffness: 160, damping: 14, mass: 0.35 });

  const onMove = (e: MouseEvent) => {
    if (reduce || !ref.current) return;
    const { left, top, width, height } = ref.current.getBoundingClientRect();
    x.set((e.clientX - (left + width / 2)) * strength);
    y.set((e.clientY - (top + height / 2)) * strength);
 };
  const onLeave = () => {
    x.set(0);
    y.set(0);
 };

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ x: sx, y: sy, display: "inline-flex" }}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
    >
      {children}
    </motion.div>
  );
}
