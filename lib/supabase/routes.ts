/** Route protection rules (pure, unit-testable).
 *  Only the dashboard overview and settings require an account.
 *  `/app/tools/*` stays public by design — tools work without sign-in,
 *  and only then is (metadata-only) history recorded for signed-in users. */

export const PROTECTED_PATHS = ["/app", "/app/settings", "/app/developer"] as const;

export function isProtectedPath(pathname: string): boolean {
  return (
    pathname === "/app" ||
    pathname === "/app/settings" ||
    pathname.startsWith("/app/settings/") ||
    pathname === "/app/developer" ||
    pathname.startsWith("/app/developer/")
  );
}

export function isToolPath(pathname: string): boolean {
  return pathname.startsWith("/app/tools/");
}

/** Where to send the user after a successful sign-in. Only same-origin
 *  app paths are honoured — never an arbitrary external URL. */
export function postLoginPath(next: string | null | undefined): string {
  if (!next) return "/app";
  if (!next.startsWith("/") || next.startsWith("//")) return "/app";
  if (next.startsWith("/login") || next.startsWith("/signup") || next.startsWith("/auth/")) return "/app";
  return next;
}
