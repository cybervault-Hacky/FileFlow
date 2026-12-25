"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import AuthShell, { authInputStyle, ErrorAlert, FieldLabel, SuccessAlert } from "@/components/auth/AuthShell";
import { useAuth } from "@/components/auth/AuthProvider";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignupPage() {
  const { user, loading, signUp } = useAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user && !sentTo) router.replace("/app");
  }, [loading, user, sentTo, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!EMAIL_RE.test(email.trim()))
      return setError("Enter a valid email address.");
    if (password.length < 6)
      return setError("Use a password of at least 6 characters.");
    if (password !== confirm)
      return setError("Those passwords don’t match.");
    setBusy(true);
    const { error, needsConfirmation } = await signUp(email.trim(), password, name.trim());
    setBusy(false);
    if (error) return setError(friendlyAuthError(error));
    if (needsConfirmation) {
      setSentTo(email.trim());
      return;
    }
    router.replace("/app");
  };

  return (
    <AuthShell
      title="Create your"
      accent="account."
      subtitle="Free forever for the essentials. Sign in only syncs your history — files are processed in your browser."
    >
      {sentTo ? (
        <>
          <SuccessAlert>
            <strong>Almost done.</strong> We sent a confirmation link to{" "}
            <strong>{sentTo}</strong>. Open it to verify your email, then sign in —
            your history will be saved from your next conversion onward.
          </SuccessAlert>
          <Link href="/login" className="btn btn-blue" style={{ width: "100%", padding: "14px 20px", fontSize: 15 }}>
            Go to sign in
          </Link>
        </>
      ) : (
        <>
          <form onSubmit={submit} noValidate style={{ display: "grid", gap: 18 }}>
            <div>
              <FieldLabel htmlFor="signup-name">Display name</FieldLabel>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                placeholder="What should we call you?"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                style={authInputStyle}
              />
            </div>
            <div>
              <FieldLabel htmlFor="signup-email">Email</FieldLabel>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={authInputStyle}
              />
            </div>
            <div>
              <FieldLabel htmlFor="signup-password">Password</FieldLabel>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={authInputStyle}
              />
            </div>
            <div>
              <FieldLabel htmlFor="signup-confirm">Confirm password</FieldLabel>
              <input
                id="signup-confirm"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat your password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                style={authInputStyle}
              />
            </div>
            <ErrorAlert message={error} />
            <button
              type="submit"
              disabled={busy}
              className="btn btn-blue"
              style={{ width: "100%", padding: "14px 20px", fontSize: 15, opacity: busy ? 0.7 : 1 }}
            >
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>
          <p style={{ textAlign: "center", fontSize: 14, color: "var(--muted)" }}>
            Already have an account?{" "}
            <Link href="/login" style={{ fontWeight: 650, color: "var(--blue)" }}>
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
