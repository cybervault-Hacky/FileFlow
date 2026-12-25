"use client";
import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { isProtectedPath } from "@/lib/supabase/routes";

/** Client-side guard for protected dashboard routes. The middleware does the
 *  server-side redirect; this covers mid-session expiry/sign-out and the
 *  unconfigured-environment case. `/app/tools/*` is never guarded. */
export { isProtectedPath };

export default function AuthGuard({ children }: { children: ReactNode }) {
  const { user, configured, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const blocked = configured && !loading && !user && isProtectedPath(pathname);

  useEffect(() => {
    if (blocked) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [blocked, pathname, router]);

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
  return <>{children}</>;
}
