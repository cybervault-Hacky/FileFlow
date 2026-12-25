"use client";
import { Loader2, ShieldAlert } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { isProtectedPath } from "@/lib/supabase/routes";
import { fetchUsageStatus, type UsageStatusInfo } from "@/lib/usage/client";

type RestrictionInfo = NonNullable<UsageStatusInfo["restriction"]>;

/** Client-side guard for protected dashboard routes. The middleware does the
 *  server-side redirect; this covers mid-session expiry/sign-out and the
 *  unconfigured-environment case. `/app/tools/*` is never guarded.
 *
 *  Accounts restricted by the Developer (suspended/banned in the Control
 *  Center) see a restriction screen instead of the dashboard. The flag
 *  comes from the server-computed /api/usage payload, and protected API
 *  operations reject restricted accounts server-side regardless of UI. */
export { isProtectedPath };

export default function AuthGuard({ children }: { children: ReactNode }) {
  const { user, configured, loading, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const blocked = configured && !loading && !user && isProtectedPath(pathname);
  const [restriction, setRestriction] = useState<RestrictionInfo | null>(null);

  useEffect(() => {
    if (blocked) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [blocked, pathname, router]);

  useEffect(() => {
    if (!user || !isProtectedPath(pathname)) return;
    let alive = true;
    void fetchUsageStatus().then((s) => {
      if (alive) setRestriction(s?.restriction ?? null);
    });
    return () => {
      alive = false;
    };
  }, [user, pathname]);

  if (configured && loading && isProtectedPath(pathname)) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: "18vh 20px", color: "var(--muted)", fontSize: 14.5 }}
      >
        <Loader2 size={26} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        Checking your session…
      </div>
    );
  }
  if (blocked) return null;

  if (restriction && isProtectedPath(pathname)) {
    const until = restriction.expiresAt
      ? new Date(restriction.expiresAt).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : null;
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "14vh 20px" }}>
        <div
          style={{
            maxWidth: 480,
            width: "100%",
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 24,
            padding: "34px 30px",
            textAlign: "center",
            boxShadow: "0 24px 60px -24px rgba(17,19,24,.18)",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 56,
              height: 56,
              borderRadius: 18,
              background: "#fef2f2",
              color: "#b91c1c",
              marginBottom: 16,
            }}
          >
            <ShieldAlert size={26} />
          </span>
          <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>
            Account {restriction.kind === "banned" ? "banned" : "suspended"}
          </h1>
          <p style={{ fontSize: 14, lineHeight: 1.65, color: "var(--muted)", margin: "0 0 6px" }}>
            {restriction.kind === "banned"
              ? "This account has been permanently banned and cannot access FileFlow."
              : "This account has been temporarily suspended and cannot use protected features."}
            {until ? ` Access is scheduled to be restored on ${until}.` : ""}
          </p>
          {restriction.reason ? (
            <p style={{ fontSize: 13, lineHeight: 1.6, color: "var(--ink-2)", background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 14px", margin: "14px 0 0" }}>
              Reason: {restriction.reason}
            </p>
          ) : null}
          <p style={{ fontSize: 12.5, color: "var(--faint)", margin: "16px 0 0" }}>
            Your files and account data are preserved. If you believe this is a mistake, contact support.
          </p>
          <button
            onClick={() => {
              void signOut().then(() => router.replace("/login"));
            }}
            className="btn btn-dark"
            style={{ marginTop: 22, padding: "11px 22px", fontSize: 14 }}
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
