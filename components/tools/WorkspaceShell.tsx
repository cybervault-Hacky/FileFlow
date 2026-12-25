"use client";
/** Shared chrome for the expansion tool workspaces: breadcrumb + title
 *  header (matching ImageWorkspace/PdfWorkspace), error banner, genuine
 *  size summaries, and the shareable-results button (Phase 10: a summary
 *  of sizes only — the private file itself is never shared). */
import { motion } from "framer-motion";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Check, ChevronRight, Share2 } from "lucide-react";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";

export const SURFACE_CARD: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 26,
  padding: "clamp(18px,2.6vw,28px)",
};

export function WorkspaceHeader({ tool, kicker }: { tool: Tool; kicker?: string }) {
  return (
    <>
      <motion.nav
        aria-label="Breadcrumb"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, color: "var(--muted)", flexWrap: "wrap" }}
      >
        <Link href="/app" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <ArrowLeft size={15} /> Dashboard
        </Link>
        <ChevronRight size={14} style={{ color: "var(--faint)" }} />
        <Link href="/app#tools" style={{ fontWeight: 600 }}>{tool.category}</Link>
        <ChevronRight size={14} style={{ color: "var(--faint)" }} />
        <span aria-current="page" style={{ color: "var(--ink)", fontWeight: 650 }}>{tool.title}</span>
      </motion.nav>
      <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.08, ease: [0.33, 1, 0.68, 1] }} style={{ marginTop: 26 }}>
        <h1 className="font-display" style={{ fontSize: "clamp(32px,4.4vw,48px)", fontWeight: 740, letterSpacing: "-0.04em", lineHeight: 1.05 }}>
          {tool.title}
        </h1>
        <p style={{ fontSize: 13, color: "var(--faint)", marginTop: 12 }}>{kicker ?? "Processed locally in your browser"}</p>
      </motion.div>
    </>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      style={{
        display: "flex", gap: 9, alignItems: "flex-start",
        background: "#fdeceb", color: "#b3261e", borderRadius: 14,
        padding: "12px 15px", fontSize: 14, lineHeight: 1.55, margin: "18px 0 0",
      }}
    >
      <AlertTriangle size={17} style={{ flex: "none", marginTop: 1 }} aria-hidden />
      <span>{message}</span>
    </p>
  );
}

export function SizesSummary({ original, final }: { original: number; final: number }) {
  const saved = original - final;
  const pct = original > 0 ? Math.round((saved / original) * 100) : 0;
  return (
    <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13.5, color: "var(--muted)" }}>
      <span>Original <strong style={{ color: "var(--ink)" }}>{formatBytes(original)}</strong></span>
      <span>Final <strong style={{ color: "var(--ink)" }}>{formatBytes(final)}</strong></span>
      {saved > 0 ? (
        <span style={{ color: "#0b6e4c", fontWeight: 650 }}>Saved {formatBytes(saved)} ({pct}%)</span>
      ) : saved < 0 ? (
        <span style={{ color: "#b3261e", fontWeight: 650 }}>Grew by {formatBytes(-saved)} ({Math.abs(pct)}%)</span>
      ) : (
        <span>Same size</span>
      )}
    </div>
  );
}

/** Genuine shareable result summary (sizes only — never the file). */
export function ShareResultButton({ originalBytes, finalBytes, toolTitle }: { originalBytes: number; finalBytes: number; toolTitle: string }) {
  const [copied, setCopied] = useState(false);
  const saved = originalBytes - finalBytes;
  const pct = originalBytes > 0 ? Math.round((saved / originalBytes) * 100) : 0;
  const text =
    saved > 0
      ? `${toolTitle} result: ${formatBytes(originalBytes)} → ${formatBytes(finalBytes)} (−${pct}%) with FileFlow.`
      : `${toolTitle} result: ${formatBytes(originalBytes)} → ${formatBytes(finalBytes)} with FileFlow.`;

  const share = async () => {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text: string }) => Promise<void> };
    try {
      if (typeof nav.share === "function") {
        await nav.share({ title: "FileFlow result", text });
        return;
      }
      throw new Error("no-share");
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        /* clipboard unavailable — the button simply does nothing harmful */
      }
    }
  };

  return (
    <button type="button" onClick={() => void share()} className="btn btn-ghost" style={{ padding: "10px 18px", fontSize: 13.5 }}>
      {copied ? <Check size={15} aria-hidden /> : <Share2 size={15} aria-hidden />}
      {copied ? "Summary copied" : "Share result summary"}
    </button>
  );
}

export function TwoColumn({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))",
        gap: 22,
        marginTop: 36,
        alignItems: "start",
      }}
    >
      <div style={{ display: "grid", gap: 18, minWidth: 0 }}>{left}</div>
      <div style={{ display: "grid", gap: 18, minWidth: 0 }}>{right}</div>
    </div>
  );
}
