"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import AuthShell, { ErrorAlert, FieldLabel, SuccessAlert } from "@/components/auth/AuthShell";
import { PasswordInput } from "@/components/auth/AuthControls";
import { useAuth } from "@/components/auth/AuthProvider";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";

export default function ResetPasswordPage() {
  const { user, loading, updatePassword } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (password.length < 6)
      return setError("Use a password of at least 6 characters.");
    if (password !== confirm)
      return setError("Those passwords don’t match.");
    setBusy(true);
    const { error } = await updatePassword(password);
    setBusy(false);
    if (error) return setError(friendlyAuthError(error));
    setDone(true);
  };

  return (
    <AuthShell
      title="Choose a new"
      accent="password."
      subtitle="You arrived from a password reset link — set a fresh password below to finish."
    >
      {done ? (
        <>
          <SuccessAlert>
            <strong>Password updated.</strong> You’re signed in with your new
            password — your history is right where you left it.
          </SuccessAlert>
          <Link href="/app" className="btn btn-blue" style={{ width: "100%", padding: "14px 20px", fontSize: 15 }}>
            Continue to dashboard
          </Link>
        </>
      ) : loading ? (
        <p role="status" style={{ fontSize: 14.5, color: "var(--muted)", display: "flex", alignItems: "center", gap: 9 }}>
          <Loader2 size={16} className="auth-spin" aria-hidden /> Checking your reset link…
        </p>
      ) : !user ? (
        <>
          <ErrorAlert message="This reset link is invalid, expired, or was already used. Request a new one and open the most recent email." />
          <Link href="/forgot-password" className="btn btn-blue" style={{ width: "100%", padding: "14px 20px", fontSize: 15 }}>
            Request a new reset link
          </Link>
        </>
      ) : (
        <form onSubmit={submit} noValidate style={{ display: "grid", gap: 18 }}>
          <div>
            <FieldLabel htmlFor="reset-password">New password</FieldLabel>
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              placeholder="At least 6 characters"
              value={password}
              onChange={setPassword}
            />
          </div>
          <div>
            <FieldLabel htmlFor="reset-confirm">Confirm new password</FieldLabel>
            <PasswordInput
              id="reset-confirm"
              autoComplete="new-password"
              placeholder="Repeat your new password"
              value={confirm}
              onChange={setConfirm}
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
            {busy ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
