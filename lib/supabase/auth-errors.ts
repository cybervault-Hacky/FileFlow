/** Map Supabase Auth errors to friendly, specific UI messages (pure). */
export function friendlyAuthError(err: unknown): string {
  /* PostgrestError values are plain objects ({ message, code, ... }), not
     Error instances — String(err) would render "[object Object]" in the UI. */
  const raw =
    err instanceof Error
      ? err.message
      : err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string"
        ? (err as { message: string }).message
        : err && typeof err === "object"
          ? ""
          : String(err ?? "");
  if (/invalid login credentials/i.test(raw))
    return "Incorrect email or password. Please try again.";
  if (/email not confirmed/i.test(raw))
    return "Please confirm your email first — check your inbox for the confirmation link.";
  if (/already registered|already exists/i.test(raw))
    return "An account with this email already exists. Try signing in instead.";
  if (/password should be|at least 6 characters/i.test(raw))
    return "That password is too short — use at least 6 characters.";
  if (/rate limit|too many/i.test(raw))
    return "Too many attempts — please wait a moment and try again.";
  if (/invalid email|unable to validate email/i.test(raw))
    return "That email address doesn’t look valid.";
  if (/session.*expired|token.*expired|jwt expired/i.test(raw))
    return "Your session expired. Please sign in again.";
  if (/provider.*not.*enabled|unsupported provider|provider is not enabled|no provider/i.test(raw))
    return "Google sign-in isn’t set up yet. Use your email and password instead — an admin can connect Google in Supabase → Authentication → Providers.";
  if (/access_denied|cancelled|canceled|user.*closed/i.test(raw))
    return "Google sign-in was cancelled. You can try again or use your email and password.";
  if (/signup.*disabled|signups disabled/i.test(raw))
    return "New registrations are currently disabled.";
  if (/network|fetch/i.test(raw))
    return "Can’t reach the server — check your connection and try again.";
  return raw || "Something went wrong. Please try again.";
}
