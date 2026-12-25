import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicProfiles } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** In-memory per-user search rate limit (30 searches/minute). Instance-local
 *  by design — a speed bump against enumeration, not a global quota. */
const hits = new Map<string, number[]>();
function rateLimited(userId: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const list = (hits.get(userId) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(userId, list);
  return list.length > 30;
}

/**
 * GET /api/friends/search?q= — find registered users by username or
 * display name. Never returns email addresses. Requires >= 2 chars and
 * is rate-limited per user to discourage enumeration.
 */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  if (rateLimited(user.id)) {
    return NextResponse.json({ code: "rate_limited", message: "Too many searches — please wait a moment." }, { status: 429 });
  }

  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });
  const safe = q.replace(/[%_\\]/g, "");
  if (safe.length < 2) return NextResponse.json({ results: [] });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const { data, error } = await admin
    .from("profiles")
    .select("id")
    .or(`username.ilike.%${safe}%,display_name.ilike.%${safe}%`)
    .neq("id", user.id)
    .limit(21);
  if (error) return NextResponse.json({ code: "search_failed" }, { status: 500 });

  const ids = ((data ?? []) as Array<{ id: string }>).map((r) => r.id).slice(0, 20);
  const profiles = await publicProfiles(admin, ids);
  return NextResponse.json({ results: ids.map((id) => profiles.get(id)).filter(Boolean) });
}
