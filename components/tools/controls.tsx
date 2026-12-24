"use client";
import type { ReactNode } from "react";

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
            background: value === o ? "var(--ink)" : "var(--surface)",
            color: value === o ? "#fff" : "var(--ink-2)",
            transition: "background .25s, color .25s, border-color .25s",
          }}
        >
          {o}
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
  outline: "none",
} as const;
