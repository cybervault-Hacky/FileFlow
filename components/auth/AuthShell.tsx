"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { AlertCircle, CheckCircle2, History, ShieldCheck, Zap } from "lucide-react";
import Logo from "@/components/layout/Logo";
import { useReducedMotionSafe } from "@/components/animations/useReducedMotionSafe";
import { isSupabaseConfigured } from "@/lib/supabase/config";

/** Inline input style kept for existing consumers (Settings). Auth pages
 *  now use the `.auth-input` class from globals.css (focus ring, hover). */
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
        display: "flex",
        gap: 9,
        alignItems: "flex-start",
        background: "#fdeceb",
        color: "#b3261e",
        borderRadius: 13,
        padding: "12px 15px",
        fontSize: 13.5,
        lineHeight: 1.55,
        margin: 0,
      }}
    >
      <AlertCircle size={17} style={{ flex: "none", marginTop: 1 }} aria-hidden />
      <span>{message}</span>
    </p>
  );
}

export function SuccessAlert({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      style={{
        display: "flex",
        gap: 9,
        alignItems: "flex-start",
        background: "#e6f6ef",
        color: "#0b6e4c",
        borderRadius: 13,
        padding: "14px 16px",
        fontSize: 14,
        lineHeight: 1.6,
      }}
    >
      <CheckCircle2 size={18} style={{ flex: "none", marginTop: 2 }} aria-hidden />
      <span>{children}</span>
    </div>
  );
}

const BRAND_FEATURES = [
  {
    Icon: ShieldCheck,
    title: "Private by design",
    body: "Your files are processed in your browser — nothing is uploaded to our servers.",
  },
  {
    Icon: Zap,
    title: "Fast, not flashy",
    body: "Drop a file, pick a setting, download. No fifty-step wizards.",
  },
  {
    Icon: History,
    title: "History that follows you",
    body: "Sign in once and your recent conversions sync across your devices.",
  },
];

/** Shared shell for /login, /signup, /forgot-password, /reset-password.
 *  Premium split-screen: quiet brand panel (desktop) + focused form column.
 *  On tablets/phones the brand panel collapses away and the form leads.
 *  Entrance is a single gentle fade/rise (Motion Primitives-style content
 *  transition), suppressed entirely for reduced-motion users. */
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
  const reduce = useReducedMotionSafe();

  return (
    <main className="auth-layout">
      {/* Brand panel — desktop only (CSS hides it below 1024px) */}
      <aside className="auth-brand" aria-label="About FileFlow">
        <div className="grid-bg auth-brand-grid" aria-hidden />
        <div className="auth-blob auth-blob-a" aria-hidden />
        <div className="auth-blob auth-blob-b" aria-hidden />
        <div style={{ position: "relative" }}>
          <Link href="/" aria-label="FileFlow home" style={{ display: "inline-flex" }}>
            <Logo />
          </Link>
        </div>
        <div style={{ position: "relative", marginTop: "auto", maxWidth: 460 }}>
          <p className="font-display" style={{ fontSize: "clamp(32px,3.4vw,46px)", fontWeight: 700, letterSpacing: "-0.035em", lineHeight: 1.06 }}>
            Every file.{" "}
            <span className="font-serif-i" style={{ color: "var(--blue)" }}>
              One simple workflow.
            </span>
          </p>
          <p style={{ fontSize: 16, color: "var(--muted)", lineHeight: 1.65, marginTop: 16 }}>
            Convert, compress and organize your files — effortlessly, and
            without leaving your browser.
          </p>
          <div style={{ marginTop: 30 }}>
            {BRAND_FEATURES.map(({ Icon, title: ft, body }) => (
              <div key={ft} className="auth-feature">
                <span className="auth-feature-icon" aria-hidden>
                  <Icon size={19} strokeWidth={2} />
                </span>
                <span>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 650 }}>{ft}</span>
                  <span style={{ display: "block", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.55, marginTop: 2 }}>
                    {body}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <p style={{ position: "relative", marginTop: 40, fontSize: 12.5, color: "var(--faint)" }}>
          JPG · PNG · WEBP · PDF — processed locally, on your device.
        </p>
      </aside>

      {/* Form column */}
      <section className="auth-formwrap">
        <motion.div
          className="auth-formcol"
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.33, 1, 0.68, 1] }}
        >
          <Link href="/" aria-label="FileFlow home" className="auth-mobile-logo">
            <Logo />
          </Link>
          <h1
            className="font-display"
            style={{ fontSize: "clamp(28px,4vw,36px)", fontWeight: 730, letterSpacing: "-0.035em", lineHeight: 1.08 }}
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
              <ErrorAlert message="Authentication isn't configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to your environment — see README “Supabase setup”." />
              <Link href="/" className="btn btn-dark" style={{ width: "100%", marginTop: 18 }}>
                Back to FileFlow
              </Link>
            </div>
          ) : (
            <div style={{ marginTop: 26, display: "grid", gap: 18 }}>{children}</div>
          )}

          <p style={{ textAlign: "center", fontSize: 12.5, color: "var(--faint)", marginTop: 22 }}>
            Files are processed in your browser — signing in only syncs your history.
          </p>
        </motion.div>
      </section>
    </main>
  );
}
