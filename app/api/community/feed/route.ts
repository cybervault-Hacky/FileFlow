import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getProfiles, shapePosts, POST_COLS, type CommunityPostRow,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/community/feed?mode=following|explore&q=&category=&sort=&offset=&limit=
 * - following: accepted-follows authors only, strictly chronological.
 * - explore: published public posts from public profiles, newest first
 *   or "useful" (genuine likes + bookmarks). Blocked authors and
 *   private profiles are always excluded. No engagement ranking tricks:
 *   the useful sort is a transparent like+bookmark sum.
 */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "explore" ? "explore" : "following";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const category = (url.searchParams.get("category") ?? "").trim().slice(0, 60);
  const sort = url.searchParams.get("sort") === "useful" && mode === "explore" ? "useful" : "newest";
  const limit = Math.min(24, Math.max(1, Number(url.searchParams.get("limit") ?? 12) || 12));
  const offset = Math.min(500, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));

  // Authors the viewer has blocked, or who blocked the viewer.
  const [{ data: blockedOut }, { data: blockedIn }] = await Promise.all([
    admin.from("blocks").select("blocked_id").eq("blocker_id", user.id),
    admin.from("blocks").select("blocker_id").eq("blocked_id", user.id),
  ]);
  const blockedAuthors = new Set<string>([
    ...(((blockedOut ?? []) as Array<{ blocked_id: string }>).map((r) => r.blocked_id)),
    ...(((blockedIn ?? []) as Array<{ blocker_id: string }>).map((r) => r.blocker_id)),
  ]);

  let query = admin
    .from("community_posts")
    .select(POST_COLS)
    .eq("status", "published")
    .range(offset, offset + limit - 1);

  if (mode === "following") {
    const { data: follows } = await admin
      .from("creator_follows")
      .select("followee_id")
      .eq("follower_id", user.id)
      .eq("status", "accepted");
    const authorIds = ((follows ?? []) as Array<{ followee_id: string }>).map((r) => r.followee_id);
    if (!authorIds.length) return NextResponse.json({ posts: [], mode });
    query = query.in("author_id", authorIds).neq("visibility", "private")
      .order("published_at", { ascending: false });
  } else {
    query = query.eq("visibility", "public");
    if (category) query = query.eq("category", category);
    if (q) query = query.or(`title.ilike.%${q}%,body.ilike.%${q}%`);
    query = sort === "useful"
      ? query.order("like_count", { ascending: false }).order("bookmark_count", { ascending: false }).order("published_at", { ascending: false })
      : query.order("published_at", { ascending: false });
  }

  const { data } = await query;
  const rows = (data ?? []) as CommunityPostRow[];
  if (!rows.length) return NextResponse.json({ posts: [], mode });

  const authorIds = [...new Set(rows.map((r) => r.author_id))];
  const profiles = await getProfiles(admin, authorIds);
  const kept = rows.filter((r) => {
    if (r.author_id === user.id) return false; // your own posts live on your profile
    if (blockedAuthors.has(r.author_id)) return false;
    const author = profiles.get(r.author_id);
    if (!author) return false;
    if (mode === "explore" && author.is_profile_public === false) return false;
    return true;
  });
  const posts = await shapePosts(admin, kept, user.id);
  return NextResponse.json({ posts, mode });
}
