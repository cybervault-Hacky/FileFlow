"use client";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import { useRef, type ReactNode, type MouseEvent } from "react";

/** Selective distorted-glass treatment.
 *  Reference: 3d-distorted-glass-effect renders a torus with
 *  MeshTransmissionMaterial (three.js / react-three-fiber) — real refraction,
 *  but a heavy WebGL payload for one decorative element.
 *  Adaptation: the same optical idea (a glass lens that bends light and
 *  catches a moving highlight) rebuilt as a lightweight DOM element —
 *  backdrop blur + saturation, an SVG displacement-filtered sheen layer,
 *  and pointer-parallax tilt driven by springs. Used in exactly two places:
 *  the hero "lens" badge and the pricing highlight card. */
export default function DistortedGlass({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const sx = useSpring(mx, { stiffness: 120, damping: 16 });
  const sy = useSpring(my, { stiffness: 120, damping: 16 });
  const rotateX = useTransform(sy, [0, 1], [5, -5]);
  const rotateY = useTransform(sx, [0, 1], [-6, 6]);
  const sheenX = useTransform(sx, [0, 1], ["-30%", "130%"]);

  const onMove = (e: MouseEvent) => {
    if (reduce || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width);
    my.set((e.clientY - r.top) / r.height);
 };

  return (
    <motion.div
      ref={ref}
      className={className}
      onMouseMove={onMove}
      onMouseLeave={() => {
        mx.set(0.5);
        my.set(0.5);
     }}
      style={{
        ...style,
        rotateX,
        rotateY,
        transformPerspective: 700,
        transformStyle: "preserve-3d",
        position: "relative",
        overflow: "hidden",
        borderRadius: 18,
        background:
          "linear-gradient(135deg, rgba(255,255,255,.55), rgba(255,255,255,.18) 45%, rgba(36,91,255,.12))",
        backdropFilter: "blur(14px) saturate(1.5)",
        WebkitBackdropFilter: "blur(14px) saturate(1.5)",
        border: "1px solid rgba(255,255,255,.65)",
        boxShadow:
          "inset 0 1px 0 rgba(255,255,255,.8), inset 0 -1px 0 rgba(255,255,255,.25), 0 24px 48px -20px rgba(17,19,24,.35)",
     }}
    >
      {/* refracted sheen sweep */}
      <motion.span
        aria-hidden
        style={{
          position: "absolute",
          top: "-40%",
          bottom: "-40%",
          width: "45%",
          left: sheenX,
          background:
            "linear-gradient(100deg, transparent, rgba(255,255,255,.55), transparent)",
          transform: "skewX(-18deg)",
          pointerEvents: "none",
       }}
      />
      <span style={{ position: "relative", zIndex: 1, display: "block" }}>{children}</span>
    </motion.div>
  );
}
