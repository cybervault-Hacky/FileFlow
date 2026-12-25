"use client";
import { useEffect, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";

/** Smooth scrolling. Technique from cards-parallax + smooth-parallax-scroll
 *  (`new Lenis()` + rAF loop). Uses the modern `lenis` package (successor of
 *  the deprecated `@studio-freight/lenis` used in both references), adds
 *  proper cleanup (the references leak their rAF loops), anchor-link support
 *  and a prefers-reduced-motion opt-out. */
export default function SmoothScroll({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return;
    let lenis: { raf: (t: number) => void; scrollTo: (t: Element | string, o?: object) => void; destroy: () => void } | undefined;
    let rafId = 0;
    let mounted = true;

    // Registered synchronously so cleanup always removes it (the previous
    // version returned this cleanup from inside the async import, where
    // React could never call it). Behaviour unchanged: lerp, anchor offset
    // and duration are exactly as before.
    const onClick = (e: globalThis.MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href");
      if (!id || id === "#") return;
      const target = document.querySelector(id);
      if (target) {
        e.preventDefault();
        lenis?.scrollTo(target as Element, { offset: -84, duration: 1.4 });
      }
    };
    document.addEventListener("click", onClick);

    (async () => {
      const { default: Lenis } = await import("lenis");
      if (!mounted) return;
      lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1 });
      const raf = (time: number) => {
        lenis?.raf(time);
        rafId = requestAnimationFrame(raf);
      };
      rafId = requestAnimationFrame(raf);
    })();

    return () => {
      mounted = false;
      document.removeEventListener("click", onClick);
      cancelAnimationFrame(rafId);
      lenis?.destroy();
    };
  }, [reduce]);

  return <>{children}</>;
}
