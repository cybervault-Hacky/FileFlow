"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import Logo from "@/components/layout/Logo";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const authInputStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid var(--line-2)",
  borderRadius: 13,
  padding: "13px 15px",
  fontSize: 15,
  background: "var(--surface)",
  outline: "none",
};

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      style={{ display: "block", fontSize: 13.5, fontWeight: 650, marginBottom: 8 }}
    >
      {children}
    </label>
  );
}

export function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      style={{
        background: "#fdeceb",
        color: "#b3261e",
        borderRadius: 13,
        padding: "12px 15px",
        fontSize: 13.5,
        lineHeight: 1.55,
      }}
    >
      {message}
    </p>
  );
}

export function SuccessAlert({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      style={{
        background: "#e6f6ef",
        color: "#0b6e4c",
        borderRadius: 13,
        padding: "14px 16px",
        fontSize: 14,
        lineHeight: 1.6,
      }}
    >
      {children}
    </div>
  );
}

/** Shared shell for /login, /signup, /forgot-password, /reset-password.
 *  Same tokens, typography and card language as the dashboard. */
export default function AuthShell({
  title,
  accent,
  subtitle,
  children,
}: {
  title: string;
  accent?: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "28px 18px 48px",
        position: "relative",
      }}
    >
      <div className="grid-bg" aria-hidden style={{ position: "absolute", inset: 0, opacity: 0.5 }} />
      <div style={{ position: "relative", width: "min(100%, 440px)" }}>
        <Link href="/" aria-label="FileFlow home" style={{ display: "inline-flex", marginBottom: 22 }}>
          <Logo />
        </Link>
        <div
          style={{
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 26,
            padding: "clamp(26px,4vw,36px)",
            boxShadow: "0 32px 70px -34px rgba(17,19,24,.30)",
          }}
        >
          <h1
            className="font-display"
            style={{ fontSize: "clamp(27px,4vw,34px)", fontWeight: 730, letterSpacing: "-0.035em", lineHeight: 1.08 }}
          >
            {title}{" "}
            {accent && (
              <span className="font-serif-i" style={{ color: "var(--blue)", fontWeight: 400 }}>
                {accent}
              </span>
            )}
          </h1>
          <p style={{ fontSize: 14.5, color: "var(--muted)", marginTop: 10, lineHeight: 1.6 }}>{subtitle}</p>

          {!isSupabaseConfigured ? (
            <div style={{ marginTop: 24 }}>
              <ErrorAlert message="Authentication isn’t configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to your environment — see README “Supabase setup”." />
              <Link href="/" className="btn btn-dark" style={{ width: "100%", marginTop: 18 }}>
                Back to FileFlow
              </Link>
            </div>
          ) : (
            <div style={{ marginTop: 26, display: "grid", gap: 18 }}>{children}</div>
          )}
        </div>
        <p style={{ textAlign: "center", fontSize: 12.5, color: "var(--faint)", marginTop: 18 }}>
          Files are processed in your browser — signing in only syncs your history.
        </p>
      </div>
    </main>
  );
}
