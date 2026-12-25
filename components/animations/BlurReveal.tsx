"use client";
import { motion } from "framer-motion";
import { useReducedMotionSafe } from "./useReducedMotionSafe";
import { Children, cloneElement, isValidElement, type ReactNode } from "react";

/** Word-by-word blur-in reveal for section headings.
 *  Technique: the generic "fade-in-blur per word" preset (cf. Motion
 *  Primitives `text-effect`, MIT) — each word rises 10px while its blur
 *  resolves from 6px, staggered left→right on scroll into view. Original
 *  implementation for FileFlow; nested accent spans (e.g. the serif-italic
 *  words) are preserved by recursively processing element children.
 *  Deterministic split → no hydration mismatch; reduced-motion renders the
 *  untouched children. Used sparingly (landing section headings only),
 *  layered inside the existing Reveal containers. */
export default function BlurReveal({ children }: { children: ReactNode }) {
  const reduce = useReducedMotionSafe();
  if (reduce) return <>{children}</>;

  let counter = 0;
  const process = (node: ReactNode): ReactNode => {
    if (typeof node === "string" || typeof node === "number") {
      return String(node)
        .split(/(\s+)/)
        .map((part, i) => {
          if (!part) return null;
          if (/^\s+$/.test(part)) return part;
          const idx = counter++;
          return (
            <motion.span
              key={idx}
              custom={idx}
              variants={{
                hidden: { opacity: 0, y: 10, filter: "blur(6px)" },
                visible: (i: number) => ({
                  opacity: 1,
                  y: 0,
                  filter: "blur(0px)",
                  transition: { duration: 0.7, delay: i * 0.045, ease: [0.33, 1, 0.68, 1] as const },
               }),
             }}
              style={{ display: "inline-block" }}
            >
              {part}
            </motion.span>
          );
       });
   }
    if (Array.isArray(node)) {
      return Children.map(node, (child, i) => (
        <span key={i} style={{ display: "contents" }}>
          {process(child)}
        </span>
      ));
   }
    if (isValidElement(node)) {
      return cloneElement(node, {}, process((node.props as { children?: ReactNode }).children));
   }
    return node;
 };

  return (
    <motion.span
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-80px" }}
    >
      {process(children)}
    </motion.span>
  );
}
