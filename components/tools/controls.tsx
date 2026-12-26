"use client";
import { motion } from "framer-motion";
import { useId, type ReactNode } from "react";

/** Shared workspace controls (extracted from ToolWorkspace, unchanged visuals). */
export function Segmented({
  options,
  value,
  onChange,
  label,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const pillId = useId();
  return (
    <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map((o) => (
        <button
          key={o}
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          style={{
            padding: "9px 15px",
            borderRadius: 999,
            fontSize: 13.5,
            fontWeight: 620,
            border: `1px solid ${value === o ? "var(--ink)" : "var(--line-2)"}`,
            background: "var(--surface)",
            color: value === o ? "#fff" : "var(--ink-2)",
            transition: "color .25s, border-color .25s",
            position: "relative",
          }}
        >
          {value === o && (
            <motion.span
              layoutId={`seg-pill-${pillId}`}
              aria-hidden
              style={{ position: "absolute", inset: 0, borderRadius: 999, background: "var(--ink)" }}
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
            />
          )}
          <span style={{ position: "relative", zIndex: 1 }}>{o}</span>
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div style={{ padding: "18px 0", borderTop: "1px solid var(--line)" }}>
      <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 12 }}>
        {label}
      </p>
      {children}
      {hint && <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 9, lineHeight: 1.55 }}>{hint}</p>}
    </div>
  );
}

export const inputStyle = {
  width: "100%",
  border: "1px solid var(--line-2)",
  borderRadius: 12,
  padding: "11px 14px",
  fontSize: 14.5,
  background: "var(--surface)",
  color: "var(--ink)",
  outline: "none",
  transition: "border-color .2s, box-shadow .2s",
} as const;
