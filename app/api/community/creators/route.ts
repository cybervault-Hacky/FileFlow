import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getProfiles, shapeCreator, verifiedCreatorIds,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/community/creators?q=&category=&limit= — discover public
 *  creators. Private profiles, the viewer, and blocked accounts never
 *  appear. Ordered by newest join date (never by follower count). */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const category = (url.searchParams.get("category") ?? "").trim().slice(0, 60);
  const limit = Math.min(24, Math.max(1, Number(url.searchParams.get("limit") ?? 18) || 18));

  let query = admin
    .from("profiles")
    .select("id, username, display_name, avatar_id, bio, website_url, creator_category, is_profile_public, created_at")
    .eq("is_profile_public", true)
    .not("username", "is", null)
    .order("created_at", { ascending: false })
    .limit(100);
  if (category) query = query.eq("creator_category", category);
  if (q) query = query.or(`username.ilike.%${q}%,display_name.ilike.%${q}%`);
  const { data } = await query;
  const rows = (data ?? []) as Array<Record<string, unknown>>;

  const [{ data: blockedOut }, { data: blockedIn }] = await Promise.all([
    admin.from("blocks").select("blocked_id").eq("blocker_id", user.id),
    admin.from("blocks").select("blocker_id").eq("blocked_id", user.id),
  ]);
  const hidden = new Set<string>([user.id]);
  for (const r of (blockedOut ?? []) as Array<{ blocked_id: string }>) hidden.add(r.blocked_id);
  for (const r of (blockedIn ?? []) as Array<{ blocker_id: string }>) hidden.add(r.blocker_id);

  const visible = rows.filter((r) => !hidden.has(String(r.id))).slice(0, limit);
  const ids = visible.map((r) => String(r.id));
  const [verified, followsRes] = await Promise.all([
    verifiedCreatorIds(admin, ids),
    ids.length
      ? admin.from("creator_follows").select("followee_id").eq("status", "accepted").in("followee_id", ids)
      : Promise.resolve({ data: [] }),
  ]);
  const followerCounts = new Map<string, number>();
  for (const r of ((followsRes.data ?? []) as Array<{ followee_id: string }>)) {
    followerCounts.set(r.followee_id, (followerCounts.get(r.followee_id) ?? 0) + 1);
  }
  const profiles = await getProfiles(admin, ids);
  const creators = ids
    .map((id) => profiles.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({
      ...shapeCreator(p, verified.has(p.id)),
      followerCount: followerCounts.get(p.id) ?? 0,
    }));
  return NextResponse.json({ creators });
}
