"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Loader2, MailCheck } from "lucide-react";
import AuthShell, { ErrorAlert, FieldLabel, SuccessAlert } from "@/components/auth/AuthShell";
import { useAuth } from "@/components/auth/AuthProvider";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!EMAIL_RE.test(email.trim()))
      return setError("Enter a valid email address.");
    setBusy(true);
    const { error } = await requestPasswordReset(email.trim());
    setBusy(false);
    if (error) return setError(friendlyAuthError(error));
    setSentTo(email.trim());
  };

  return (
    <AuthShell
      title="Reset your"
      accent="password."
      subtitle="Enter the email on your account and we’ll send you a link to choose a new password."
    >
      {sentTo ? (
        <>
          <SuccessAlert>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 650 }}>
              <MailCheck size={17} aria-hidden /> Check your inbox.
            </span>{" "}
            If an account exists for <strong>{sentTo}</strong>, a reset link is on
            its way. Check your inbox — and your spam folder, just in case. The link
            opens this page where you can set a new password.
          </SuccessAlert>
          <Link href="/login" className="btn btn-blue" style={{ width: "100%", padding: "14px 20px", fontSize: 15 }}>
            Back to sign in
          </Link>
        </>
      ) : (
        <>
          <form onSubmit={submit} noValidate style={{ display: "grid", gap: 18 }}>
            <div>
              <FieldLabel htmlFor="forgot-email">Email</FieldLabel>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="auth-input"
              />
            </div>
            <ErrorAlert message={error} />
            <button
              type="submit"
              disabled={busy}
              className="btn btn-blue"
              style={{ width: "100%", padding: "14px 20px", fontSize: 15, opacity: busy ? 0.75 : 1 }}
            >
              {busy && <Loader2 size={17} className="auth-spin" aria-hidden />}
              {busy ? "Sending…" : "Send reset link"}
            </button>
          </form>
          <p style={{ textAlign: "center", fontSize: 14, color: "var(--muted)" }}>
            Remembered it?{" "}
            <Link href="/login" style={{ fontWeight: 650, color: "var(--blue)" }}>
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
