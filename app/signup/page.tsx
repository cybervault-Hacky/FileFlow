"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Loader2, MailCheck } from "lucide-react";
import AuthShell, { ErrorAlert, FieldLabel, SuccessAlert } from "@/components/auth/AuthShell";
import { GoogleSignInButton, OrDivider, PasswordInput } from "@/components/auth/AuthControls";
import { useAuth } from "@/components/auth/AuthProvider";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";
import { postLoginPath } from "@/lib/supabase/routes";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function SignupForm() {
  const { user, loading, signUp } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const next = postLoginPath(search.get("next"));
  const refCode = search.get("ref")?.trim() || search.get("referral")?.trim() || "";

  /* Remember the referral code for server attribution after signup (and
     for Google OAuth, where it cannot ride along in user metadata). */
  useEffect(() => {
    if (!refCode) return;
    try { window.localStorage.setItem("ff:referral_code", refCode.toUpperCase()); } catch { /* private mode */ }
  }, [refCode]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user && !sentTo) router.replace(next);
  }, [loading, user, sentTo, next, router]);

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
    const { error, needsConfirmation } = await signUp(email.trim(), password, name.trim(), next, refCode || null);
    setBusy(false);
    if (error) return setError(friendlyAuthError(error));
    if (needsConfirmation) {
      setSentTo(email.trim());
      return;
    }
    router.replace(next);
  };

  const loginHref = next !== "/app" ? `/login?next=${encodeURIComponent(next)}` : "/login";

  return (
    <AuthShell
      title="Create your"
      accent="account."
      subtitle="Free forever for the essentials. Sign in only syncs your history — files are processed in your browser."
    >
      {sentTo ? (
        <>
          <SuccessAlert>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 650 }}>
              <MailCheck size={17} aria-hidden /> Almost done.
            </span>{" "}
            We sent a confirmation link to <strong>{sentTo}</strong>. Open it to
            verify your email, then sign in — your history will be saved from
            your next conversion onward.
          </SuccessAlert>
          <Link href={loginHref} className="btn btn-blue" style={{ width: "100%", padding: "14px 20px", fontSize: 15 }}>
            Go to sign in
          </Link>
        </>
      ) : (
        <>
          <GoogleSignInButton nextPath={next} disabled={busy} onError={setError} />
          <OrDivider />
          <form onSubmit={submit} noValidate style={{ display: "grid", gap: 18 }}>
            <div>
              <FieldLabel htmlFor="signup-name">Full name</FieldLabel>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                placeholder="What should we call you?"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="auth-input"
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
                className="auth-input"
              />
            </div>
            <div>
              <FieldLabel htmlFor="signup-password">Password</FieldLabel>
              <PasswordInput
                id="signup-password"
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={password}
                onChange={setPassword}
              />
            </div>
            <div>
              <FieldLabel htmlFor="signup-confirm">Confirm password</FieldLabel>
              <PasswordInput
                id="signup-confirm"
                autoComplete="new-password"
                placeholder="Repeat your password"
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
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>
          <p style={{ textAlign: "center", fontSize: 14, color: "var(--muted)" }}>
            Already have an account?{" "}
            <Link href={loginHref} style={{ fontWeight: 650, color: "var(--blue)" }}>
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}
