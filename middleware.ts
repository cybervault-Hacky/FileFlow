import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/** Protected routes only: the dashboard overview and settings.
 *  `/app/tools/*` intentionally stays public (tools work without an account),
 *  so it is excluded from the matcher. */
export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ["/app", "/app/settings", "/app/settings/:path*", "/app/developer", "/app/developer/:path*"],
};
