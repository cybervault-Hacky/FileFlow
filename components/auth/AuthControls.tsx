"use client";
import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";

/** Password input with a show/hide toggle. The toggle is a real <button>
 *  with an aria-label + aria-pressed state, so it's keyboard/screen-reader
 *  friendly and never submits the form. */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete = "current-password",
  placeholder,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: "current-password" | "new-password";
  placeholder?: string;
  disabled?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-pw-wrap">
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="auth-input auth-input-pw"
      />
      <button
        type="button"
        className="auth-eye"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        tabIndex={-1}
      >
        {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}

/** Visual "OR" separator between OAuth and email/password forms. */
export function OrDivider() {
  return (
    <div className="auth-divider" role="separator" aria-hidden="true">
      <span>or</span>
    </div>
  );
}

/** Multicolor Google "G" (devicons/devicon `google-original`, MIT). */
function GoogleMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 128 128" aria-hidden="true" focusable="false" style={{ flex: "none" }}>
      <path fill="#fff" d="M44.59 4.21a63.28 63.28 0 004.33 120.9 67.6 67.6 0 0032.36.35 57.13 57.13 0 0025.9-13.46 57.44 57.44 0 0016-26.26 74.33 74.33 0 001.61-33.58H65.27v24.69h34.47a29.72 29.72 0 01-12.66 19.52 36.16 36.16 0 01-13.93 5.5 41.29 41.29 0 01-15.1 0A37.16 37.16 0 0144 95.74a39.3 39.3 0 01-14.5-19.42 38.31 38.31 0 010-24.63 39.25 39.25 0 019.18-14.91A37.17 37.17 0 0176.13 27a34.28 34.28 0 0113.64 8q5.83-5.8 11.64-11.63c2-2.09 4.18-4.08 6.15-6.22A61.22 61.22 0 0087.2 4.59a64 64 0 00-42.61-.38z" />
      <path fill="#e33629" d="M44.59 4.21a64 64 0 0142.61.37 61.22 61.22 0 0120.35 12.62c-2 2.14-4.11 4.14-6.15 6.22Q95.58 29.23 89.77 35a34.28 34.28 0 00-13.64-8 37.17 37.17 0 00-37.46 9.74 39.25 39.25 0 00-9.18 14.91L8.76 35.6A63.53 63.53 0 0144.59 4.21z" />
      <path fill="#f8bd00" d="M3.26 51.5a62.93 62.93 0 015.5-15.9l20.73 16.09a38.31 38.31 0 000 24.63q-10.36 8-20.73 16.08a63.33 63.33 0 01-5.5-40.9z" />
      <path fill="#587dbd" d="M65.27 52.15h59.52a74.33 74.33 0 01-1.61 33.58 57.44 57.44 0 01-16 26.26c-6.69-5.22-13.41-10.4-20.1-15.62a29.72 29.72 0 0012.66-19.54H65.27c-.01-8.22 0-16.45 0-24.68z" />
      <path fill="#319f43" d="M8.75 92.4q10.37-8 20.73-16.08A39.3 39.3 0 0044 95.74a37.16 37.16 0 0014.08 6.08 41.29 41.29 0 0015.1 0 36.16 36.16 0 0013.93-5.5c6.69 5.22 13.41 10.4 20.1 15.62a57.13 57.13 0 01-25.9 13.47 67.6 67.6 0 01-32.36-.35 63 63 0 01-23-11.59A63.73 63.73 0 018.75 92.4z" />
    </svg>
  );
}

/** Real Google sign-in via Supabase Auth OAuth.
 *  Calls `signInWithOAuth({ provider: "google" })`, which redirects the
 *  browser to Google and back to /auth/callback. If the Google provider
 *  isn't enabled in the Supabase dashboard yet, Supabase returns an error
 *  and we show it inline — the button never pretends to work. */
export function GoogleSignInButton({
  nextPath,
  disabled,
  onError,
}: {
  /** Sanitised post-login destination (e.g. "/app/settings"). */
  nextPath?: string;
  disabled?: boolean;
  onError: (message: string) => void;
}) {
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    if (busy || disabled) return;
    setBusy(true);
    const { error } = await signInWithGoogle(nextPath);
    if (error) {
      setBusy(false);
      onError(friendlyAuthError(error));
    }
    // On success the browser is redirecting to Google — stay in loading state.
  };

  return (
    <button type="button" className="auth-google" onClick={start} disabled={busy || disabled}>
      {busy ? (
        <Loader2 size={18} className="auth-spin" aria-hidden />
      ) : (
        <GoogleMark />
      )}
      {busy ? "Redirecting to Google…" : "Continue with Google"}
    </button>
  );
}
