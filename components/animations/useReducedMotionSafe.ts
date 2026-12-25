"use client";
import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

/** Hydration-safe reduced-motion flag.
 *  framer-motion's `useReducedMotion` reads `matchMedia` during the first
 *  client render, while the server always renders `false` — so any
 *  component that branches its initial render (structure or `initial`
 *  props) on it hydration-mismatches for users with OS reduced-motion on.
 *  This wrapper reports `false` until after mount (identical to the server
 *  render), then adopts the real preference. Post-mount behaviour is
 *  unchanged; entrance states simply resolve to their reduced form one
 *  frame later. */
export function useReducedMotionSafe(): boolean {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted ? !!reduce : false;
}

export default useReducedMotionSafe;
