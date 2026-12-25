"use client";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import { useEffect, useRef, useState } from "react";

/** Ambient pointer spotlight (hero backdrop layer).
 *  Technique adapted from Motion Primitives `Spotlight` (spring-smoothed
 *  pointer tracking with listener cleanup via AbortController), written for
 *  FileFlow's softer brand treatment: a wide, very low-opacity blue radial
 *  that only appears while the pointer is over the parent section. The
 *  parent's existing backdrop (grid + FLOW outline type) is untouched —
 *  this layer sits between it and the content.
 *  Guards: renders nothing for reduced-motion users or coarse pointers
 *  (touch), and removes every listener on unmount. */
export default function Spotlight({ size = 560 }: { size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const [fine, setFine] = useState(false);
  const [hovered, setHovered] = useState(false);

  const mx = useSpring(0, { stiffness: 60, damping: 20, mass: 0.4 });
  const my = useSpring(0, { stiffness: 60, damping: 20, mass: 0.4 });
  const left = useTransform(mx, (x) => x - size / 2);
  const top = useTransform(my, (y) => y - size / 2);

  // The glow layer itself always renders (opacity 0 until hovered) so the
  // ref exists on mount; only listener attachment is gated on fine pointers.
  useEffect(() => {
    setFine(window.matchMedia("(pointer: fine)").matches);
 }, []);

  useEffect(() => {
    if (reduce || !fine) return;
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const ctrl = new AbortController();
    const onMove = (e: MouseEvent) => {
      const r = parent.getBoundingClientRect();
      mx.set(e.clientX - r.left);
      my.set(e.clientY - r.top);
   };
    parent.addEventListener("mousemove", onMove, { signal: ctrl.signal, passive: true });
    parent.addEventListener("mouseenter", () => setHovered(true), { signal: ctrl.signal });
    parent.addEventListener("mouseleave", () => setHovered(false), { signal: ctrl.signal });
    return () => ctrl.abort();
 }, [mx, my, reduce, fine]);

  if (reduce) return null;

  return (
    <motion.div
      ref={ref}
      aria-hidden
      style={{
        left,
        top,
        width: size,
        height: size,
        position: "absolute",
        borderRadius: "50%",
        pointerEvents: "none",
        background:
          "radial-gradient(circle, rgba(36,91,255,.13) 0%, rgba(36,91,255,.05) 45%, transparent 70%)",
        opacity: hovered ? 1 : 0,
        transition: "opacity .6s ease",
     }}
    />
  );
}
