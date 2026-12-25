"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import AuthShell, { ErrorAlert, FieldLabel } from "@/components/auth/AuthShell";
import { GoogleSignInButton, OrDivider, PasswordInput } from "@/components/auth/AuthControls";
import { useAuth } from "@/components/auth/AuthProvider";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";
import { postLoginPath } from "@/lib/supabase/routes";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginForm() {
  const { user, loading, signIn } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const next = postLoginPath(search.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Includes OAuth failures redirected back from /auth/callback (?error=).
  const [error, setError] = useState<string | null>(() => {
    const e = search.get("error");
    return e ? friendlyAuthError(e) : null;
  });
  const [busy, setBusy] = useState(false);

  // Already signed in → straight to the dashboard (or the requested page).
  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!EMAIL_RE.test(email.trim()))
      return setError("Enter a valid email address.");
    if (!password) return setError("Enter your password.");
    setBusy(true);
    const { error } = await signIn(email.trim(), password);
    setBusy(false);
    if (error) return setError(friendlyAuthError(error));
    router.replace(next);
  };

  const signupHref = next !== "/app" ? `/signup?next=${encodeURIComponent(next)}` : "/signup";

  return (
    <AuthShell
      title="Welcome"
      accent="back."
      subtitle="Sign in to sync your processing history across devices. Your files always stay in your browser."
    >
      <GoogleSignInButton nextPath={next} disabled={busy} onError={setError} />
      <OrDivider />
      <form onSubmit={submit} noValidate style={{ display: "grid", gap: 18 }}>
        <div>
          <FieldLabel htmlFor="login-email">Email</FieldLabel>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
            className="auth-input"
          />
        </div>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <FieldLabel htmlFor="login-password">Password</FieldLabel>
            <Link href="/forgot-password" className="auth-link" style={{ fontSize: 13, fontWeight: 600, color: "var(--blue)" }}>
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={setPassword}
            disabled={busy}
          />
        </div>
        <ErrorAlert message={error} />
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="btn btn-blue"
          style={{ width: "100%", padding: "14px 20px", fontSize: 15, opacity: busy ? 0.75 : 1 }}
        >
          {busy && <Loader2 size={17} className="auth-spin" aria-hidden />}
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p style={{ textAlign: "center", fontSize: 14, color: "var(--muted)" }}>
        Don’t have an account?{" "}
        <Link href={signupHref} className="auth-link" style={{ fontWeight: 650, color: "var(--blue)" }}>
          Sign up
        </Link>
      </p>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
