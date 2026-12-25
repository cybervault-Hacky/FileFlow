"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/** Route-change transition.
 *  Adapted from nextjs-framer-page-transition `Layout/Curve`
 *  (SVG path morph `curve()` + `translate` overlay, ease [0.76,0,0.24,1]).
 *  The reference is a Pages-Router demo; here the same curve-sweep is driven
 *  by App-Router `usePathname()` via AnimatePresence keyed on the route, and
 *  shortened so navigation to the dashboard never feels blocked. */
export default function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const reduce = useReducedMotionSafe();
  const [vh, setVh] = useState(900);

  useEffect(() => {
    const set = () => setVh(window.innerHeight);
    set();
    window.addEventListener("resize", set);
    return () => window.removeEventListener("resize", set);
 }, []);

  if (reduce) return <>{children}</>;

  const initialPath = `M0 0 L1000 0 L1000 ${vh * 0.35} Q500 ${vh * 0.1} 0 ${vh * 0.35} L0 0`;
  const targetPath = `M0 0 L1000 0 L1000 ${vh * 0.35} Q500 ${vh * 0.55} 0 ${vh * 0.35} L0 0`;

  return (
    <>
      <AnimatePresence mode="wait">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.45, ease: [0.33, 1, 0.68, 1] }}
        >
          {children}
        </motion.div>
      </AnimatePresence>

      {/* Curve sweep overlay — keyed with the route so it replays per navigation */}
      <AnimatePresence>
        <motion.div
          key={`curve-${pathname}`}
          style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 90 }}
          initial={{ y: "-100%" }}
          animate={{ y: "-100%", transitionEnd: { y: "100%" } }}
          exit={{ y: "-100%" }}
          transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}
        >
          <svg
            viewBox={`0 0 1000 ${vh * 0.4}`}
            preserveAspectRatio="none"
            style={{ width: "100%", height: vh * 0.4 }}
          >
            <motion.path
              d={targetPath}
              fill="#111318"
              initial={{ d: initialPath }}
              animate={{ d: targetPath }}
              transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}
            />
          </svg>
        </motion.div>
      </AnimatePresence>
    </>
  );
}
