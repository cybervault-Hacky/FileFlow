"use client";
import { motion, useSpring, useTransform } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import { useEffect } from "react";

/** Spring-animated integer counter.
 *  Adapted from Motion Primitives `AnimatedNumber` (MIT): a framer-motion
 *  spring drives a transformed MotionValue rendered as text, so counting —
 *  including between arbitrary value changes like history rows being
 *  deleted — never re-renders React. Falls back to the static value for
 *  reduced-motion users. */
export default function AnimatedNumber({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const reduce = useReducedMotionSafe();
  const spring = useSpring(0, { stiffness: 140, damping: 28 });
  const display = useTransform(spring, (c) => Math.round(c).toLocaleString());

  useEffect(() => {
    spring.set(value);
 }, [spring, value]);

  if (reduce) return <span className={className}>{value.toLocaleString()}</span>;

  return (
    <motion.span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {display}
    </motion.span>
  );
}
